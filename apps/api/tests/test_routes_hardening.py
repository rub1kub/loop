import hashlib
import hmac
import json
import re
from datetime import UTC, datetime, timedelta
from pathlib import Path
from types import SimpleNamespace
from urllib.parse import urlencode

import pytest
from sqlalchemy import select

from app.config import get_settings
from app.models import ReferralAttribution, ReferralCode, User, Wallet
from app.modules.bank.models import BankPosition, BankPositionStatus
from app.modules.duel.models import DuelInvitation, DuelOffer, OfferState
from app.security import AuthenticationError
from app.ton import TonProviderError, verify_direct_accept_permit


def signed_init_data(telegram_id: int, *, start_param: str | None = None) -> str:
    values = {
        "auth_date": str(int(datetime.now(UTC).timestamp())),
        "query_id": f"AAE-{telegram_id}",
        "user": json.dumps(
            {"id": telegram_id, "first_name": f"User {telegram_id}"}, separators=(",", ":")
        ),
    }
    if start_param:
        values["start_param"] = start_param
    check = "\n".join(f"{key}={values[key]}" for key in sorted(values))
    secret = hmac.new(b"WebAppData", b"123456:test-token", hashlib.sha256).digest()
    values["hash"] = hmac.new(secret, check.encode(), hashlib.sha256).hexdigest()
    return urlencode(values)


async def auth_headers(
    client, telegram_id: int, *, start_param: str | None = None
) -> dict[str, str]:
    response = await client.post(
        "/api/v1/auth/telegram",
        json={"init_data": signed_init_data(telegram_id, start_param=start_param)},
    )
    assert response.status_code == 200, response.text
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


async def add_wallet(app, telegram_id: int, byte: str) -> Wallet:
    async with app.state.session_factory() as db:
        user = await db.scalar(select(User).where(User.telegram_id == telegram_id))
        assert user is not None
        wallet = Wallet(
            user_id=user.id,
            network=-3,
            address="0:" + byte * 64,
            public_key=("a" if byte != "a" else "b") * 64,
        )
        db.add(wallet)
        await db.commit()
        await db.refresh(wallet)
        return wallet


def offer_for(
    user: User,
    wallet: Wallet,
    offer_id: int,
    *,
    chance_bps: int,
    stake_nano: int,
    opponent_stake_nano: int,
    mode: str = "afk",
) -> DuelOffer:
    return DuelOffer(
        onchain_offer_id=offer_id,
        query_id=offer_id,
        user_id=user.id,
        wallet_id=wallet.id,
        owner_wallet=wallet.address,
        network=-3,
        contract_address="0:" + "1" * 64,
        chance_bps=chance_bps,
        total_pool_nano=stake_nano + opponent_stake_nano,
        stake_nano=stake_nano,
        opponent_stake_nano=opponent_stake_nano,
        fee_bps=250,
        payout_nano=(stake_nano + opponent_stake_nano) * 9750 // 10_000,
        commitment_hex="ab" * 32,
        mode=mode,
        state=OfferState.OPEN.value,
        expires_at=datetime.now(UTC) + timedelta(minutes=10),
    )


@pytest.mark.asyncio
async def test_authentication_and_wallet_challenge_are_fail_closed_and_one_time(
    client, app
) -> None:
    assert (await client.get("/api/v1/me")).status_code == 401
    assert (
        await client.post("/api/v1/auth/telegram", json={"init_data": "hash=00"})
    ).status_code == 401
    headers = await auth_headers(client, 700_001)
    updated = await client.patch(
        "/api/v1/me/settings",
        headers=headers,
        json={
            "onboarding_seen": True,
            "onboarding_enabled": False,
            "result_notifications_enabled": False,
        },
    )
    assert updated.status_code == 200
    assert updated.json()["onboarding_enabled"] is False
    assert updated.json()["result_notifications_enabled"] is False
    challenge = await client.post("/api/v1/wallet/challenge", headers=headers, json={})
    assert challenge.status_code == 200
    payload = challenge.json()["payload"]
    assert await app.state.challenge_store.consume(payload) is not None
    assert await app.state.challenge_store.consume(payload) is None


@pytest.mark.asyncio
async def test_quotes_reject_invalid_terms_and_second_active_operation(client, app) -> None:
    telegram_id = 700_002
    headers = await auth_headers(client, telegram_id)
    await add_wallet(app, telegram_id, "2")
    invalid = await client.post(
        "/api/v1/duels/offers/quote",
        headers=headers,
        json={
            "offer_id": 2001,
            "chance_bps": 3300,
            "stake_nano": 1_000_000_000,
            "commitment_hex": "ab" * 32,
        },
    )
    assert invalid.status_code == 422
    common = {
        "offer_id": 2001,
        "chance_bps": 5000,
        "stake_nano": 2_000_000_000,
        "commitment_hex": "ab" * 32,
    }
    created = await client.post("/api/v1/duels/offers/quote", headers=headers, json=common)
    assert created.status_code == 201, created.text
    second = await client.post(
        "/api/v1/duels/offers/quote", headers=headers, json={**common, "offer_id": 2002}
    )
    assert second.status_code == 409


@pytest.mark.asyncio
async def test_afk_matchmaking_selects_only_complementary_open_offer(client, app) -> None:
    first_id, second_id = 700_003, 700_004
    await auth_headers(client, first_id)
    second_headers = await auth_headers(client, second_id)
    first_wallet = await add_wallet(app, first_id, "3")
    await add_wallet(app, second_id, "4")
    async with app.state.session_factory() as db:
        first_user = await db.scalar(select(User).where(User.telegram_id == first_id))
        assert first_user is not None
        db.add(
            offer_for(
                first_user,
                first_wallet,
                3001,
                chance_bps=5000,
                stake_nano=1_000_000_000,
                opponent_stake_nano=1_000_000_000,
            )
        )
        await db.commit()
    quote = await client.post(
        "/api/v1/duels/offers/quote",
        headers=second_headers,
        json={
            "offer_id": 3002,
            "chance_bps": 5000,
            "stake_nano": 1_000_000_000,
            "commitment_hex": "ef" * 32,
        },
    )
    assert quote.status_code == 201, quote.text
    assert quote.json()["transaction"]["counter_offer_id"] == 3001


@pytest.mark.asyncio
async def test_discarding_an_unfunded_afk_quote_releases_its_opponent(client, app) -> None:
    first_id, second_id, third_id = 700_031, 700_032, 700_033
    await auth_headers(client, first_id)
    second_headers = await auth_headers(client, second_id)
    third_headers = await auth_headers(client, third_id)
    first_wallet = await add_wallet(app, first_id, "c")
    await add_wallet(app, second_id, "d")
    await add_wallet(app, third_id, "e")
    async with app.state.session_factory() as db:
        first_user = await db.scalar(select(User).where(User.telegram_id == first_id))
        assert first_user is not None
        db.add(
            offer_for(
                first_user,
                first_wallet,
                3031,
                chance_bps=5000,
                stake_nano=500_000_000,
                opponent_stake_nano=500_000_000,
            )
        )
        await db.commit()

    quote_body = {
        "offer_id": 3032,
        "chance_bps": 5000,
        "stake_nano": 500_000_000,
        "commitment_hex": "ef" * 32,
    }
    quote = await client.post("/api/v1/duels/offers/quote", headers=second_headers, json=quote_body)
    assert quote.status_code == 201, quote.text
    assert quote.json()["transaction"]["counter_offer_id"] == 3031

    discarded = await client.post("/api/v1/duels/offers/3032/discard", headers=second_headers)
    assert discarded.status_code == 204
    async with app.state.session_factory() as db:
        counter = await db.scalar(select(DuelOffer).where(DuelOffer.onchain_offer_id == 3031))
        assert counter is not None
        assert counter.state == OfferState.OPEN.value
        assert counter.reserved_until is None

    retry = await client.post(
        "/api/v1/duels/offers/quote",
        headers=third_headers,
        json={**quote_body, "offer_id": 3033},
    )
    assert retry.status_code == 201, retry.text
    assert retry.json()["transaction"]["counter_offer_id"] == 3031


@pytest.mark.asyncio
async def test_new_asymmetric_duel_offer_is_rejected(client, app) -> None:
    telegram_id = 700_011
    headers = await auth_headers(client, telegram_id)
    await add_wallet(app, telegram_id, "b")
    quote = await client.post(
        "/api/v1/duels/offers/quote",
        headers=headers,
        json={
            "offer_id": 3011,
            "chance_bps": 2500,
            "stake_nano": 1_000_000_000,
            "commitment_hex": "ad" * 32,
            "mode": "afk",
        },
    )
    assert quote.status_code == 422
    assert "50/50" in quote.text


@pytest.mark.asyncio
async def test_direct_quote_creates_the_onchain_invite_id_before_inline_sharing(
    client, app
) -> None:
    telegram_id = 700_010
    headers = await auth_headers(client, telegram_id)
    await add_wallet(app, telegram_id, "a")
    quote = await client.post(
        "/api/v1/duels/offers/quote",
        headers=headers,
        json={
            "offer_id": 3010,
            "chance_bps": 5000,
            "stake_nano": 1_000_000_000,
            "commitment_hex": "ac" * 32,
            "mode": "direct",
        },
    )
    assert quote.status_code == 201, quote.text
    transaction = quote.json()["transaction"]
    assert transaction["operation"] == "open_direct_offer"
    assert len(transaction["invite_id_hex"]) == 64
    assert transaction["direct_signature_hex"] is None
    async with app.state.session_factory() as db:
        invitation = await db.scalar(select(DuelInvitation))
        offer = await db.scalar(select(DuelOffer).where(DuelOffer.onchain_offer_id == 3010))
        assert invitation is not None and offer is not None
        assert invitation.invite_id_hex == transaction["invite_id_hex"]
        assert offer.invite_id_hex == invitation.invite_id_hex


@pytest.mark.asyncio
async def test_direct_invitation_is_explicitly_accepted_and_cannot_be_stolen(client, app) -> None:
    owner_id, receiver_id, third_id = 700_005, 700_006, 700_007
    owner_headers = await auth_headers(client, owner_id)
    receiver_headers = await auth_headers(client, receiver_id)
    third_headers = await auth_headers(client, third_id)
    owner_wallet = await add_wallet(app, owner_id, "5")
    await add_wallet(app, receiver_id, "6")
    async with app.state.session_factory() as db:
        owner = await db.scalar(select(User).where(User.telegram_id == owner_id))
        assert owner is not None
        offer = offer_for(
            owner,
            owner_wallet,
            4001,
            chance_bps=7500,
            stake_nano=3_000_000_000,
            opponent_stake_nano=1_000_000_000,
            mode="direct",
        )
        offer.invite_id_hex = "4d" * 32
        db.add(offer)
        await db.flush()
        db.add(
            DuelInvitation(
                code="direct-loop-4001",
                creator_user_id=owner.id,
                creator_offer_id=offer.id,
                invite_id_hex="4d" * 32,
                expires_at=datetime.now(UTC) + timedelta(minutes=10),
            )
        )
        await db.commit()
    assert (
        await client.get("/api/v1/invites/direct-loop-4001", headers=owner_headers)
    ).status_code == 409
    preview = await client.get("/api/v1/invites/direct-loop-4001", headers=receiver_headers)
    assert preview.status_code == 200
    accepted = await client.post(
        "/api/v1/invites/direct-loop-4001/accept", headers=receiver_headers
    )
    assert accepted.status_code == 200
    assert (
        await client.post("/api/v1/invites/direct-loop-4001/accept", headers=third_headers)
    ).status_code == 409
    quote = await client.post(
        "/api/v1/duels/offers/quote",
        headers=receiver_headers,
        json={
            "offer_id": 4002,
            "chance_bps": 2500,
            "stake_nano": 1_000_000_000,
            "commitment_hex": "cd" * 32,
            "challenge_code": "direct-loop-4001",
        },
    )
    assert quote.status_code == 201, quote.text
    transaction = quote.json()["transaction"]
    assert transaction["operation"] == "accept_direct_offer"
    assert transaction["counter_offer_id"] == 4001
    assert transaction["direct_counter_offer_id"] == 4001
    assert verify_direct_accept_permit(
        get_settings().duel_invite_public_key,
        transaction["direct_signature_hex"],
        network=-3,
        contract_address=transaction["contract_address"],
        invite_id_hex="4d" * 32,
        counter_offer_id=4001,
        invited_address="0:" + "6" * 64,
        valid_until=transaction["direct_valid_until"],
    )

    discarded = await client.post("/api/v1/duels/offers/4002/discard", headers=receiver_headers)
    assert discarded.status_code == 204
    async with app.state.session_factory() as db:
        creator_offer = await db.scalar(select(DuelOffer).where(DuelOffer.onchain_offer_id == 4001))
        assert creator_offer is not None
        invitation = await db.scalar(
            select(DuelInvitation).where(DuelInvitation.creator_offer_id == creator_offer.id)
        )
        assert invitation is not None
        assert creator_offer.state == OfferState.OPEN.value
        assert creator_offer.reserved_until is None
        assert invitation.state == "accepted"

    retry = await client.post(
        "/api/v1/duels/offers/quote",
        headers=receiver_headers,
        json={
            "offer_id": 4003,
            "chance_bps": 2500,
            "stake_nano": 1_000_000_000,
            "commitment_hex": "ce" * 32,
            "challenge_code": "direct-loop-4001",
        },
    )
    assert retry.status_code == 201, retry.text
    assert retry.json()["transaction"]["operation"] == "accept_direct_offer"


@pytest.mark.asyncio
async def test_referral_attribution_is_once_only_and_not_self_referential(client, app) -> None:
    inviter_id, invitee_id = 700_008, 700_009
    await auth_headers(client, inviter_id)
    async with app.state.session_factory() as db:
        inviter = await db.scalar(select(User).where(User.telegram_id == inviter_id))
        assert inviter is not None
        db.add(ReferralCode(code="looprefcode", owner_user_id=inviter.id))
        await db.commit()
    await auth_headers(client, invitee_id, start_param="ref_looprefcode")
    await auth_headers(client, invitee_id, start_param="ref_looprefcode")
    async with app.state.session_factory() as db:
        rows = (await db.scalars(select(ReferralAttribution))).all()
        assert len(rows) == 1
        assert rows[0].status == "pending"


@pytest.mark.asyncio
async def test_non_business_endpoints_are_fail_closed(client) -> None:
    assert (await client.get("/live")).json() == {"status": "ok"}
    assert (await client.get("/metrics")).status_code == 200
    webhook = await client.post("/api/internal/telegram/webhook", json={})
    assert webhook.status_code == 403


def test_public_security_headers_use_values_browsers_honor() -> None:
    # A misspelled directive value is silently ignored by every browser, so the
    # snippet keeps looking hardened while the protection is off. Pin the exact
    # tokens instead of only checking that the header name is present.
    snippet = (
        Path(__file__).resolve().parents[3] / "deploy" / "nginx" / "loop-security-headers.conf"
    ).read_text()
    directives: dict[str, str] = {}
    for line in snippet.splitlines():
        match = re.fullmatch(r'\s*add_header\s+(\S+)\s+(".*"|\S+)\s+always;\s*', line)
        if match:
            directives[match.group(1)] = match.group(2).strip('"')

    assert directives["X-Content-Type-Options"] == "nosniff"
    assert directives["Referrer-Policy"] == "strict-origin-when-cross-origin"
    assert directives["Strict-Transport-Security"].startswith("max-age=31536000")
    assert "includeSubDomains" in directives["Strict-Transport-Security"]

    parts = [item.strip() for item in directives["Content-Security-Policy"].split(";")]
    policy = {
        part.split(" ", 1)[0]: part.split(" ", 1)[-1] for part in parts if part
    }
    assert policy["default-src"] == "'self'"
    assert "https://tonbridge.telegram.org" in policy["connect-src"].split()
    assert "https://*.telegram.org" not in policy["connect-src"].split()
    assert policy["object-src"] == "'none'"
    assert policy["base-uri"] == "'none'"
    assert policy["frame-ancestors"] == "https://web.telegram.org https://*.telegram.org"
    assert "'unsafe-eval'" not in directives["Content-Security-Policy"]


@pytest.mark.asyncio
async def test_switching_wallets_releases_the_old_one_before_claiming_the_new(
    client, app, monkeypatch
) -> None:
    settings = get_settings()
    old_address = "0:" + "a1" * 32
    new_address = "0:" + "b2" * 32
    headers = await auth_headers(client, 700_042)

    async with app.state.session_factory() as db:
        user = await db.scalar(select(User).where(User.telegram_id == 700_042))
        # The ids decide the order SQLAlchemy emits the two UPDATEs in, and
        # that order is what makes this fail or pass. Pinned so the row being
        # activated goes first — the losing order, and the one production hit.
        db.add(
            Wallet(
                id="ffffffff-0000-0000-0000-00000000old0",
                user_id=user.id,
                network=settings.ton_network_id,
                address=old_address.upper(),
                public_key="c3" * 32,
            )
        )
        # The wallet being switched to is already on file from an earlier link,
        # which is what made the two UPDATEs land in one flush in production.
        db.add(
            Wallet(
                id="00000000-0000-0000-0000-00000000new0",
                user_id=user.id,
                network=settings.ton_network_id,
                address=new_address.upper(),
                public_key="d4" * 32,
                active=False,
            )
        )
        await db.commit()

    challenge = await client.post("/api/v1/wallet/challenge", headers=headers, json={})
    payload = challenge.json()["payload"]

    async def public_key(_address: str) -> str:
        return "d4" * 32

    monkeypatch.setattr(app.state.ton_client, "get_wallet_public_key", public_key)
    monkeypatch.setattr(
        "app.routes.verify_ton_proof", lambda **_kwargs: new_address.upper()
    )

    response = await client.post(
        "/api/v1/wallet/verify",
        headers=headers,
        json={
            "address": new_address,
            "network": settings.ton_network_id,
            "publicKey": "d4" * 32,
            "proof": {
                "timestamp": int(datetime.now(UTC).timestamp()),
                "domain": {"lengthBytes": 9, "value": "loop.test"},
                "signature": "s" * 88,
                "payload": payload,
            },
        },
    )

    assert response.status_code == 200, response.text
    assert response.json()["address"] == new_address.upper()
    async with app.state.session_factory() as db:
        active = (
            await db.scalars(
                select(Wallet).where(Wallet.user_id == user.id, Wallet.active.is_(True))
            )
        ).all()
    assert [wallet.address for wallet in active] == [new_address.upper()]


async def test_a_wallet_held_by_a_live_position_says_so(app, client, monkeypatch) -> None:
    # Refusing the switch is right — the queue owes money to the wallet that
    # bought the place. But the refusal used to be English, and the interface
    # only shows a message it recognises as written for a person, so it arrived
    # as the blank "не удалось подтвердить кошелёк" and a tester spent an
    # evening thinking his wallet would not connect.
    settings = get_settings()
    old_address = "0:" + "e1" * 32
    new_address = "0:" + "e2" * 32
    headers = await auth_headers(client, 700_099)

    async with app.state.session_factory() as db:
        user = await db.scalar(select(User).where(User.telegram_id == 700_099))
        wallet = Wallet(
            user_id=user.id,
            network=settings.ton_network_id,
            address=old_address.upper(),
            public_key="c1" * 32,
        )
        db.add(wallet)
        await db.flush()
        db.add(
            BankPosition(
                position_id=990_001,
                query_id=990_001,
                user_id=user.id,
                wallet_id=wallet.id,
                owner_wallet=old_address.upper(),
                network=settings.ton_network_id,
                contract_address=settings.bank_contract_address,
                principal_nano=1_000_000_000,
                multiplier_bps=20_000,
                target_payout_nano=2_000_000_000,
                remaining_amount_nano=2_000_000_000,
                current_status=BankPositionStatus.QUEUED.value,
            )
        )
        await db.commit()

    challenge = await client.post("/api/v1/wallet/challenge", headers=headers, json={})
    payload = challenge.json()["payload"]

    async def public_key(_address: str) -> str:
        return "d2" * 32

    monkeypatch.setattr(app.state.ton_client, "get_wallet_public_key", public_key)
    monkeypatch.setattr("app.routes.verify_ton_proof", lambda **_kwargs: new_address.upper())

    response = await client.post(
        "/api/v1/wallet/verify",
        headers=headers,
        json={
            "address": new_address,
            "network": settings.ton_network_id,
            "publicKey": "d2" * 32,
            "proof": {
                "timestamp": int(datetime.now(UTC).timestamp()),
                "domain": {"lengthBytes": 9, "value": "loop.test"},
                "signature": "s" * 88,
                "payload": payload,
            },
        },
    )

    assert response.status_code == 409, response.text
    detail = response.json()["detail"]
    assert "BANK" in detail
    assert "DUEL" not in detail  # only the side actually holding it
    # Cyrillic is what makes the interface show it instead of a fallback.
    assert any("Ѐ" <= character <= "ӿ" for character in detail)


@pytest.mark.parametrize("with_hint", [True, False])
async def test_wallet_public_key_hint_does_not_override_the_authoritative_key(
    app, client, monkeypatch, with_hint
) -> None:
    settings = get_settings()
    address = "0:" + "e3" * 32
    headers = await auth_headers(client, 700_100)
    challenge = await client.post("/api/v1/wallet/challenge", headers=headers, json={})
    payload = challenge.json()["payload"]

    async def public_key(_address: str) -> str:
        return "d3" * 32

    verified_with: list[str] = []

    def verify(**kwargs) -> str:
        verified_with.append(kwargs["public_key_hex"])
        return address.upper()

    monkeypatch.setattr(app.state.ton_client, "get_wallet_public_key", public_key)
    monkeypatch.setattr("app.routes.verify_ton_proof", verify)
    response = await client.post(
        "/api/v1/wallet/verify",
        headers=headers,
        json={
            "address": address,
            "network": settings.ton_network_id,
            # Deliberately differs from the authoritative on-chain key.
            **({"publicKey": "d4" * 32} if with_hint else {}),
            "proof": {
                "timestamp": int(datetime.now(UTC).timestamp()),
                "domain": {"lengthBytes": 9, "value": "loop.test"},
                "signature": "s" * 88,
                "payload": payload,
            },
        },
    )

    assert response.status_code == 200, response.text
    assert verified_with == ["d3" * 32]


async def test_wallet_proof_failure_is_not_reported_as_an_expired_api_session(
    app, client, monkeypatch
) -> None:
    settings = get_settings()
    address = "0:" + "e5" * 32
    headers = await auth_headers(client, 700_102)
    challenge = await client.post("/api/v1/wallet/challenge", headers=headers, json={})
    payload = challenge.json()["payload"]

    async def public_key(_address: str) -> str:
        return "d6" * 32

    def invalid_proof(**_kwargs) -> str:
        raise AuthenticationError("invalid TON proof signature")

    monkeypatch.setattr(app.state.ton_client, "get_wallet_public_key", public_key)
    monkeypatch.setattr("app.routes.verify_ton_proof", invalid_proof)
    request = {
        "address": address,
        "network": settings.ton_network_id,
        "publicKey": "d6" * 32,
        "proof": {
            "timestamp": int(datetime.now(UTC).timestamp()),
            "domain": {"lengthBytes": 9, "value": "loop.test"},
            "signature": "s" * 88,
            "payload": payload,
        },
    }

    response = await client.post("/api/v1/wallet/verify", headers=headers, json=request)
    assert response.status_code == 422, response.text
    assert "не подтвердил владение" in response.json()["detail"]

    replay = await client.post(
        "/api/v1/wallet/verify",
        headers=headers,
        json=request,
    )
    assert replay.status_code == 409, replay.text
    assert "устарело" in replay.json()["detail"]


async def test_wallet_public_key_provider_failure_is_actionable(app, client, monkeypatch) -> None:
    settings = get_settings()
    headers = await auth_headers(client, 700_101)
    challenge = await client.post("/api/v1/wallet/challenge", headers=headers, json={})

    async def unavailable(_address: str) -> str:
        raise TonProviderError("provider details must not reach the user")

    monkeypatch.setattr(app.state.ton_client, "get_wallet_public_key", unavailable)
    response = await client.post(
        "/api/v1/wallet/verify",
        headers=headers,
        json={
            "address": "0:" + "e4" * 32,
            "network": settings.ton_network_id,
            "publicKey": "d5" * 32,
            "proof": {
                "timestamp": int(datetime.now(UTC).timestamp()),
                "domain": {"lengthBytes": 9, "value": "loop.test"},
                "signature": "s" * 88,
                "payload": challenge.json()["payload"],
            },
        },
    )

    assert response.status_code == 503, response.text
    assert "сначала отправь" in response.json()["detail"]
    assert "provider details" not in response.text


async def test_a_duel_shared_to_a_friend_finally_credits_the_player(app, client) -> None:
    # Attribution only ever fired on a bare `ref_`, and every duel invitation
    # went out as `duel` or `duel_<challenge>`. So the one action that actually
    # spreads the product — calling a friend out — credited nobody, and the two
    # percent the inviter is promised never began.
    from app.models import ReferralAttribution, ReferralCode

    inviter_headers = await auth_headers(client, 700_301)
    async with app.state.session_factory() as db:
        inviter = await db.scalar(select(User).where(User.telegram_id == 700_301))
        db.add(ReferralCode(code="duelcode", owner_user_id=inviter.id))
        await db.commit()
        inviter_id = inviter.id
    assert inviter_headers

    await auth_headers(client, 700_302, start_param="duel-ref_duelcode")
    await auth_headers(client, 700_303, start_param="duel_abc123-ref_duelcode")
    # The plain form has to keep working exactly as before.
    await auth_headers(client, 700_304, start_param="ref_duelcode")
    # And an intention with no invitation on it credits no one.
    await auth_headers(client, 700_305, start_param="duel_abc123")

    async with app.state.session_factory() as db:
        credited = (
            await db.scalars(
                select(User.telegram_id)
                .join(ReferralAttribution, ReferralAttribution.invitee_user_id == User.id)
                .where(ReferralAttribution.inviter_user_id == inviter_id)
            )
        ).all()
    assert sorted(credited) == [700_302, 700_303, 700_304]


async def test_an_expired_stake_is_named_as_something_to_take_back(
    app, client, monkeypatch
) -> None:
    # Telling a player to wait for a duel whose clock ran out hours ago is
    # telling them to wait forever. The stake is theirs, and taking it back
    # needs a signature from the very wallet they are trying to replace — so
    # the refusal has to name the way out, not just the wall.
    settings = get_settings()
    old_address = "0:" + "f1" * 32
    new_address = "0:" + "f2" * 32
    headers = await auth_headers(client, 700_401)

    async with app.state.session_factory() as db:
        user = await db.scalar(select(User).where(User.telegram_id == 700_401))
        wallet = Wallet(
            user_id=user.id,
            network=settings.ton_network_id,
            address=old_address.upper(),
            public_key="c9" * 32,
        )
        db.add(wallet)
        await db.flush()
        offer = offer_for(
            user, wallet, 990_401, chance_bps=5_000, stake_nano=1_000_000_000,
            opponent_stake_nano=1_000_000_000,
        )
        offer.network = settings.ton_network_id
        offer.expires_at = datetime.now(UTC) - timedelta(hours=6)
        db.add(offer)
        await db.commit()

    challenge = await client.post("/api/v1/wallet/challenge", headers=headers, json={})
    payload = challenge.json()["payload"]

    async def public_key(_address: str) -> str:
        return "d9" * 32

    monkeypatch.setattr(app.state.ton_client, "get_wallet_public_key", public_key)
    monkeypatch.setattr("app.routes.verify_ton_proof", lambda **_kwargs: new_address.upper())

    response = await client.post(
        "/api/v1/wallet/verify",
        headers=headers,
        json={
            "address": new_address,
            "network": settings.ton_network_id,
            "publicKey": "d9" * 32,
            "proof": {
                "timestamp": int(datetime.now(UTC).timestamp()),
                "domain": {"lengthBytes": 9, "value": "loop.test"},
                "signature": "s" * 88,
                "payload": payload,
            },
        },
    )

    assert response.status_code == 409, response.text
    detail = response.json()["detail"]
    assert "просрочена" in detail
    assert "Верни" in detail
    # Never the advice that cannot work.
    assert "Дождись" not in detail


async def test_a_shared_challenge_previews_from_the_receivers_side(app, client) -> None:
    # The card's button says "принять вызов", so the person who tapped it gets
    # the exact challenge: whose call, what it asks of THEM, and whether it is
    # still standing — an answered challenge says so instead of pretending.
    settings = get_settings()
    creator_headers = await auth_headers(client, 700_501)
    receiver_headers = await auth_headers(client, 700_502)

    async with app.state.session_factory() as db:
        creator = await db.scalar(select(User).where(User.telegram_id == 700_501))
        creator.first_name = "Иван"
        creator.username = "ivan_loop"
        wallet = Wallet(
            user_id=creator.id,
            network=settings.ton_network_id,
            address="0:" + "d5" * 32,
            public_key="e5" * 32,
        )
        db.add(wallet)
        await db.flush()
        offer = offer_for(
            creator, wallet, 990_501, chance_bps=5_000, stake_nano=1_000_000_000,
            opponent_stake_nano=1_000_000_000,
        )
        offer.network = settings.ton_network_id
        db.add(offer)
        await db.commit()

    body = (
        await client.get("/api/v1/duels/offers/990501/preview", headers=receiver_headers)
    ).json()
    assert body == {
        "creator_first_name": "Иван",
        "creator_username": "ivan_loop",
        "stake_nano": 1_000_000_000,
        "receiver_chance_bps": 5_000,
        "open": True,
    }

    class FakeBot:
        def __init__(self) -> None:
            self.session = app.state.bot.session

        async def save_prepared_inline_message(self, **_kwargs):
            return SimpleNamespace(
                id="prepared-reserved-duel",
                expiration_date=datetime(2030, 1, 1, tzinfo=UTC),
            )

    # A quote can reserve an AFK offer for a few seconds before its wallet is
    # signed. The creator is still searching during that window and must not
    # lose the ability to share the same challenge after returning to LOOP.
    app.state.bot = FakeBot()
    async with app.state.session_factory() as db:
        stored = await db.scalar(select(DuelOffer).where(DuelOffer.onchain_offer_id == 990_501))
        stored.state = OfferState.RESERVED.value
        stored.reserved_until = datetime.now(UTC) + timedelta(minutes=5)
        await db.commit()
    reserved = (
        await client.get("/api/v1/duels/offers/990501/preview", headers=receiver_headers)
    ).json()
    assert reserved["open"] is True
    shared = await client.post(
        "/api/v1/duels/offers/990501/share", headers=creator_headers, json={}
    )
    assert shared.status_code == 200, shared.text
    assert shared.json()["prepared_message_id"] == "prepared-reserved-duel"

    async with app.state.session_factory() as db:
        stored = await db.scalar(select(DuelOffer).where(DuelOffer.onchain_offer_id == 990_501))
        stored.expires_at = datetime.now(UTC) - timedelta(minutes=1)
        await db.commit()
    gone = (
        await client.get("/api/v1/duels/offers/990501/preview", headers=receiver_headers)
    ).json()
    assert gone["open"] is False


async def test_two_lonely_offers_get_a_permissionless_wedding(app, client) -> None:
    # Matching happens at quote time, so two people who tap within the funding
    # window each open a parallel offer and stand side by side for fifteen
    # minutes, invisible to each other. The contract lets either of them send
    # MatchOffers for gas money; the intent finds the oldest complement.
    settings = get_settings()
    my_headers = await auth_headers(client, 700_601)
    await auth_headers(client, 700_602)

    async with app.state.session_factory() as db:
        me = await db.scalar(select(User).where(User.telegram_id == 700_601))
        other = await db.scalar(select(User).where(User.telegram_id == 700_602))
        my_wallet = Wallet(
            user_id=me.id, network=settings.ton_network_id,
            address="0:" + "a7" * 32, public_key="b7" * 32,
        )
        their_wallet = Wallet(
            user_id=other.id, network=settings.ton_network_id,
            address="0:" + "c7" * 32, public_key="d7" * 32,
        )
        db.add_all([my_wallet, their_wallet])
        await db.flush()
        mine = offer_for(
            me, my_wallet, 990_601, chance_bps=5_000,
            stake_nano=500_000_000, opponent_stake_nano=500_000_000,
        )
        theirs = offer_for(
            other, their_wallet, 990_602, chance_bps=5_000,
            stake_nano=500_000_000, opponent_stake_nano=500_000_000,
        )
        for offer in (mine, theirs):
            offer.network = settings.ton_network_id
            offer.contract_address = "0:" + "e7" * 32
            offer.funding_tx_hash = f"funded-{offer.onchain_offer_id}"
        db.add_all([mine, theirs])
        await db.commit()

    intent = (
        await client.post("/api/v1/duels/offers/990601/match-intent", headers=my_headers)
    ).json()
    assert intent["operation"] == "match_offers"
    assert intent["offer_id"] == 990_601
    assert intent["counter_offer_id"] == 990_602

    # Alone again once the counter is spoken for.
    async with app.state.session_factory() as db:
        counter = await db.scalar(select(DuelOffer).where(DuelOffer.onchain_offer_id == 990_602))
        counter.state = OfferState.RESERVED.value
        await db.commit()
    refused = await client.post("/api/v1/duels/offers/990601/match-intent", headers=my_headers)
    assert refused.status_code == 404
