export type Tab = 'bank' | 'duel' | 'teams' | 'rating' | 'profile';

export interface TelegramWebApp {
  initData: string;
  initDataUnsafe?: {
    start_param?: string;
    user?: {
      id: number;
      first_name: string;
      username?: string;
      allows_write_to_pm?: boolean;
    };
  };
  version: string;
  platform: string;
  colorScheme: 'light' | 'dark';
  isFullscreen?: boolean;
  viewportHeight?: number;
  viewportStableHeight?: number;
  safeAreaInset?: { top: number; bottom: number; left: number; right: number };
  contentSafeAreaInset?: { top: number; bottom: number; left: number; right: number };
  ready?(): void;
  expand?(): void;
  isVersionAtLeast?(version: string): boolean;
  requestFullscreen?(): void;
  exitFullscreen?(): void;
  setHeaderColor?(color: string): void;
  setBackgroundColor?(color: string): void;
  setBottomBarColor?(color: string): void;
  disableVerticalSwipes?(): void;
  enableClosingConfirmation?(): void;
  onEvent?(event: string, callback: (payload?: { isStateStable?: boolean }) => void): void;
  offEvent?(event: string, callback: (payload?: { isStateStable?: boolean }) => void): void;
  openLink?(url: string): void;
  openTelegramLink(url: string): void;
  switchInlineQuery?(query: string, chooseChatTypes?: string[]): void;
  shareMessage?(messageId: string, callback?: (shared: boolean) => void): void;
  requestWriteAccess?(callback?: (allowed: boolean) => void): void;
  /** Bot API 8.0+. Angles are radians, unlike the W3C sensor API's degrees. */
  DeviceOrientation?: {
    isStarted: boolean;
    absolute: boolean;
    alpha: number;
    beta: number;
    gamma: number;
    start(
      params: { refresh_rate?: number; need_absolute?: boolean },
      callback?: (started: boolean) => void,
    ): void;
    stop(callback?: (stopped: boolean) => void): void;
  };
  BackButton: {
    show(): void;
    hide(): void;
    onClick(callback: () => void): void;
    offClick(callback: () => void): void;
  };
  MainButton: {
    show(): void;
    hide(): void;
    enable(): void;
    disable(): void;
    setText(text: string): void;
    onClick(callback: () => void): void;
    offClick(callback: () => void): void;
  };
  HapticFeedback: {
    impactOccurred(style: 'light' | 'medium' | 'heavy' | 'rigid' | 'soft'): void;
    notificationOccurred(type: 'error' | 'success' | 'warning'): void;
    selectionChanged(): void;
  };
  SecureStorage?: {
    setItem(key: string, value: string, callback?: (error: string | null) => void): void;
    getItem(key: string, callback: (error: string | null, value: string | null) => void): void;
    removeItem(key: string, callback?: (error: string | null) => void): void;
  };
  /** Bot API 6.9 — present far more widely than SecureStorage's 9.0. */
  CloudStorage?: {
    setItem(key: string, value: string, callback?: (error: string | null) => void): void;
    getItem(key: string, callback: (error: string | null, value: string | null) => void): void;
    removeItem(key: string, callback?: (error: string | null) => void): void;
  };
}

export interface User {
  id: string;
  telegram_id: number;
  username: string | null;
  first_name: string;
  photo_url: string | null;
  onboarding_seen: boolean;
  onboarding_enabled: boolean;
  result_notifications_enabled: boolean;
}

export interface ResultCard {
  id: string;
  mode: 'bank' | 'duel' | 'bank_entry';
  payout_nano: number;
  contributed_nano: number;
  result_nano: number;
  queue_position: number | null;
  proof_url: string;
  image_url: string;
  seen_at: string | null;
  created_at: string;
}

export interface PreparedResultShare {
  prepared_message_id: string;
  expiration_date: string;
  fallback_query: string;
}

export interface Wallet {
  address: string;
  network: number;
  verified_at: string;
}

export interface ModeStats {
  active: number;
  completed: number;
  total: number;
}

export interface PlushBrick {
  verified: boolean;
  balance_nano: number;
  holder: boolean;
  duel_fee_bps: number;
  fee_discount_active: boolean;
}

export interface Profile {
  user: User;
  wallet: Wallet | null;
  bank: ModeStats;
  duel: ModeStats;
  plush_brick: PlushBrick;
  duel_stake: { min_stake_nano: number; max_stake_nano: number };
  announcement: Announcement | null;
  /** False keeps the client on the waiting screen: signed in, counting down. */
  app_open: boolean;
  season2_pilot?: boolean;
  launch_at: string | null;
}

export interface PrelaunchLeader {
  first_name: string;
  username: string | null;
  invited: number;
  is_me: boolean;
}

export interface Prelaunch {
  launch_at: string | null;
  referral_code: string;
  referral_url: string;
  invited: number;
  rank: number | null;
  leaderboard: PrelaunchLeader[];
  participants: number;
}

export interface ChallengePreview {
  creator_first_name: string;
  creator_username: string | null;
  stake_nano: number;
  receiver_chance_bps: number;
  open: boolean;
}

export interface Announcement {
  text: string;
  url: string | null;
}

export type BankStatus =
  'pending_confirmation' | 'queued' | 'partially_funded' | 'completed' | 'payout_sent' | 'failed';

export interface BankPosition {
  id: string;
  position_id: number;
  owner_wallet: string;
  principal_nano: number;
  multiplier_bps: 12500 | 15000 | 20000;
  target_payout_nano: number;
  funded_amount_nano: number;
  remaining_amount_nano: number;
  progress_bps: number;
  queue_index: number | null;
  queue_position: number | null;
  /** How much of the money that must arrive before this payout already has. */
  queue_progress_bps: number;
  queue_ahead: number;
  queue_ahead_nano: number;
  queue_eta_seconds: number | null;
  current_status: BankStatus;
  funding_transaction: string | null;
  payout_transaction: string | null;
  proof_url: string | null;
  created_at: string;
  completed_at: string | null;
}

export interface BankQuote {
  position: BankPosition;
  transaction: {
    operation: 'create_bank_position';
    query_id: number;
    position_id: number;
    contract_address: string;
    amount_nano: string;
    principal_nano: string;
    multiplier_bps: number;
    valid_until: number;
    network: number;
    fee_nano: string;
  };
}

export interface BankPreview {
  principal_nano: number;
  multiplier_bps: number;
  target_payout_nano: number;
  fee_nano: number;
  gas_nano: number;
  transaction_amount_nano: number;
  contract_address: string;
  network: number;
}

export interface BankLimit {
  completed_positions: number;
  principal_limit_nano: number;
  next_limit_nano: number | null;
  completions_until_next: number | null;
  /** Выше этой суммы цель ×2 недоступна. */
  double_limit_nano: number;
}

export interface BankQueuePulse {
  bank_enabled: boolean;
  active_positions: number;
  minimum_entry_nano: number;
  minimum_entry_payouts: number;
  next_payout_gross_nano: number;
  updated_at: string;
  wave: BankWave | null;
}

export interface BankWave {
  id: string;
  state: 'upcoming' | 'active' | 'goal_reached' | 'missed' | 'awaiting_boost' | 'completed';
  starts_at: string;
  ends_at: string;
  participants: number;
  goal: number;
  boost_nano: number;
  boost_confirmed: boolean;
  proof_url: string | null;
  closer_name: string | null;
  closer_username: string | null;
  is_closer: boolean;
  last_move_deadline?: string | null;
}

export interface Offer {
  id: string;
  onchain_offer_id: number;
  chance_bps: number;
  total_pool_nano: number;
  stake_nano: number;
  opponent_stake_nano: number;
  fee_bps: number;
  fee_exempt: boolean;
  payout_nano: number;
  net_profit_nano: number;
  mode: 'afk' | 'direct';
  direct_opponent_wallet: string | null;
  state: string;
  expires_at: string;
  funding_tx_hash: string | null;
  funding_proof_url: string | null;
}

export interface OfferQuote {
  offer: Offer;
  transaction: {
    operation: 'open_offer' | 'open_direct_offer' | 'accept_direct_offer';
    query_id: number;
    offer_id: number;
    counter_offer_id: number;
    contract_address: string;
    amount_nano: string;
    valid_until: number;
    network: number;
    chance_bps: number;
    stake_nano: string;
    opponent_stake_nano: string;
    total_pool_nano: string;
    commitment_hex: string;
    expires_at: number;
    commitment_domain: number;
    fee_bps: number;
    invite_id_hex: string | null;
    direct_counter_offer_id: number;
    direct_valid_until: number;
    direct_signature_hex: string | null;
    holder_fee_supported: boolean;
    holder_valid_until: number;
    holder_signature_hex: string | null;
  };
}

export interface ContractState {
  mode: 'bank' | 'duel';
  network: number;
  address: string;
  status: string;
  balance_nano: number;
  code_hash: string;
  code_hash_matches: boolean;
  /** Null when the contract could not be asked; treat that as closed. */
  paused: boolean | null;
  last_transaction_hash: string | null;
  last_transaction_url: string | null;
  wallet_balance_nano: number | null;
}

export interface Duel {
  id: string;
  onchain_duel_id: number;
  state: string;
  offer_id: number;
  own_revealed: boolean;
  chance_bps: number;
  stake_nano: number;
  opponent_stake_nano: number;
  total_pool_nano: number;
  fee_exempt: boolean;
  payout_nano: number;
  boost_deadline: string | null;
  hard_deadline: string | null;
  boost_revision: number;
  reveal_deadline: string;
  boost_events: DuelBoost[];
  /** A duel is a person against a person; the other person has a name. */
  opponent_first_name: string | null;
  opponent_username: string | null;
  opponent_has_photo: boolean;
  winner_wallet: string | null;
  settled_tx_hash: string | null;
  settlement_proof_url: string | null;
}

export interface DuelBoost {
  revision: number;
  side: 'you' | 'opponent';
  amount_nano: number;
  chance_bps: number;
  tx_hash: string;
  proof_url: string;
  created_at: string;
}

export interface DuelBoostIntent {
  operation: 'boost_duel';
  query_id: number;
  offer_id: number;
  duel_id: number;
  contract_address: string;
  amount_nano: string;
  boost_nano: string;
  expected_revision: number;
  min_chance_bps: number;
  valid_until: number;
  network: number;
}

export interface ActionIntent {
  operation: 'reveal' | 'cancel_offer' | 'expire_offer' | 'expire_duel' | 'match_offers';
  query_id: number;
  offer_id: number;
  duel_id: number;
  counter_offer_id: number;
  contract_address: string;
  amount_nano: string;
  valid_until: number;
  network: number;
}

export interface ReferralPayout {
  id: string;
  address: string;
  amount_nano: number;
  state: string;
  created_at: string;
}

export interface Referral {
  code: string;
  url: string;
  invited: number;
  qualified: number;
  turns_accepted: number;
  reward_points: number;
  reward_nano: number;
  /** Личная ставка человека в базисных пунктах — не всегда общая. */
  share_bps: number;
  /** Начислено минус выплаченное минус то, что висит в открытой заявке. */
  available_nano: number;
  minimum_payout_nano: number;
  pending_payout: ReferralPayout | null;
  history: {
    cause: string;
    reward_points: number;
    reward_nano: number;
    payout_tx_hash: string | null;
    created_at: string;
    invitee_first_name: string | null;
    invitee_username: string | null;
    deposit_nano: number;
  }[];
}

export interface InviteRaceEntry {
  rank: number;
  first_name: string;
  username: string | null;
  earned_nano: number;
  invited: number;
  is_me: boolean;
}

export interface RatingFormulaItem {
  code: string;
  label: string;
  points: number;
}

export interface RatingEntry {
  rank: number;
  user_id: string;
  first_name: string;
  username: string | null;
  photo_url: string | null;
  score: number;
  level: 'SIGNAL' | 'PULSE' | 'ORBIT' | 'LOOP';
  bank_payouts: number;
  duel_settlements: number;
  timely_reveals: number;
  missed_reveals: number;
  qualified_referrals: number;
  proofs: number;
  reliability_bps: number;
  earned_nano: number;
  is_me: boolean;
}

export interface RatingPulse {
  active_participants: number;
  active_bank: number;
  active_duels: number;
  proofs_24h: number;
}

export interface Rating {
  season_id: string;
  season_name: string;
  starts_at: string;
  ends_at: string;
  me: RatingEntry;
  leaderboard: RatingEntry[];
  circle: RatingEntry[];
  pulse: RatingPulse;
  formula: RatingFormulaItem[];
  invite_race: InviteRaceEntry[];
  invite_race_me: InviteRaceEntry | null;
  invite_race_ends_at: string | null;
}

export interface TeamSeason {
  id: string;
  key: string;
  name: string;
  starts_at: string;
  ends_at: string;
  competition: 'bank_flow';
}

export interface TeamEntry {
  id: string;
  slug: string;
  name: string;
  description: string;
  tag: string;
  mark: number;
  avatar_url: string | null;
  join_policy: 'open' | 'request' | 'invite';
  member_count: number;
  active_members: number;
  flow_nano: number;
  bank_entries: number;
  bank_payouts: number;
  duel_settlements: number;
  rank: number;
  is_mine: boolean;
}

export interface TeamMember {
  user_id: string;
  first_name: string;
  username: string | null;
  photo_url: string | null;
  role: 'owner' | 'admin' | 'member';
  joined_at: string;
  flow_nano: number;
  bank_entries: number;
  bank_payouts: number;
  duel_settlements: number;
  is_me: boolean;
}

export interface TeamActivity {
  id: string;
  kind: 'bank_entry' | 'bank_payout' | 'duel_settlement';
  user_id: string;
  first_name: string;
  username: string | null;
  amount_nano: number;
  tx_hash: string;
  event_at: string;
}

export interface TeamJoinRequest {
  id: string;
  user_id: string;
  first_name: string;
  username: string | null;
  photo_url: string | null;
  created_at: string;
}

export interface TeamDetail extends TeamEntry {
  my_role: 'owner' | 'admin' | 'member' | null;
  my_join_state: 'none' | 'pending' | 'joined';
  my_flow_nano: number;
  top_members: TeamMember[];
  recent_activity: TeamActivity[];
  pending_requests: TeamJoinRequest[];
}

export interface TeamOverview {
  season: TeamSeason;
  my_team: TeamDetail | null;
  leaderboard: TeamEntry[];
}

export interface TeamInvitePreview {
  token: string;
  expires_at: string;
  team: TeamEntry;
  inviter_name: string;
}

export interface TeamJoinResult {
  state: 'joined' | 'requested';
  team: TeamDetail;
}

export interface TeamMembersPage {
  items: TeamMember[];
  total: number;
  offset: number;
  limit: number;
}

export interface Invite {
  code: string;
  creator_name: string;
  creator_username: string | null;
  stake_nano: number;
  total_pool_nano: number;
  chance_bps: 2500 | 5000 | 7500;
  payout_nano: number;
  net_profit_nano: number;
  counter_offer_id: number;
  expires_at: string;
}
