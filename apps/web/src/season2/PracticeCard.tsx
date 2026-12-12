import { useEffect, useState } from 'react';
import { exactAmount } from './amounts';
import type { Movement } from './pilot-ledger';

async function drawCard(amount: string) {
  const canvas = document.createElement('canvas');
  canvas.width = 960;
  canvas.height = 720;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw Error();
  ctx.fillStyle = '#252029';
  ctx.fillRect(0, 0, 960, 720);
  ctx.fillStyle = '#c9aaff';
  ctx.fillRect(0, 0, 960, 14);
  ctx.font = 'bold 34px system-ui';
  ctx.fillText('LOOP   /   ПИРАМИДА', 54, 87);
  ctx.save();
  ctx.translate(775, 214);
  ctx.rotate(-0.16);
  ctx.strokeStyle = '#ffdea2';
  ctx.lineWidth = 28;
  ctx.beginPath();
  ctx.ellipse(0, 0, 62, 81, 0, 0, 2 * Math.PI);
  ctx.stroke();
  for (const x of [25, 58]) {
    ctx.fillStyle = '#fff4df';
    ctx.beginPath();
    ctx.ellipse(x, -50, 17, 22, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#2d2330';
    ctx.beginPath();
    ctx.arc(x + 5, -50, 6, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  ctx.fillStyle = '#fff4df';
  ctx.font = 'bold 44px system-ui';
  ctx.fillText('Забрано в тренировке', 54, 289);
  ctx.font = 'bold 116px system-ui';
  ctx.fillText(amount, 48, 429, 855);
  ctx.fillStyle = '#d5bac4';
  ctx.font = 'bold 44px system-ui';
  ctx.fillText('игровых GRAM', 57, 497);
  ctx.fillStyle = '#736174';
  ctx.fillRect(54, 584, 852, 2);
  ctx.fillStyle = '#e2d4e5';
  ctx.font = '30px system-ui';
  ctx.fillText('Сезон 02   ·   Не перевод в кошелёк', 54, 650);
  const blob = await new Promise<Blob>((ok, no) =>
    canvas.toBlob((b) => (b ? ok(b) : no(Error())), 'image/png'),
  );
  return new File([blob], 'loop-test-payout.png', { type: 'image/png' });
}
export function PracticeCard({ receipt }: { receipt: Movement }) {
  const data = {
    amount: exactAmount(receipt.amount),
    title: 'LOOP · Тренировка',
    text:
      'Тренировка LOOP · Забрано ' +
      exactAmount(receipt.amount) +
      ' игровых GRAM. Без перевода в кошелёк.',
  };
  const [asset, setAsset] = useState<{ file: File; url: string } | null>(null),
    [status, tell] = useState('');
  useEffect(() => {
    let mounted = true,
      url = '';
    void drawCard(data.amount)
      .then((file) => {
        if (mounted) {
          url = URL.createObjectURL(file);
          setAsset({ file, url });
        }
      })
      .catch(() => {
        if (mounted) tell('Картинка недоступна.');
      });
    return () => {
      mounted = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [data.amount]);
  const files = asset ? [asset.file] : [];
  const native =
    files.length > 0 &&
    typeof navigator.share === 'function' &&
    typeof navigator.canShare === 'function' &&
    navigator.canShare({ files });
  async function send() {
    try {
      await navigator.share({ title: data.title, text: data.text, files });
      tell('Карточка передана');
    } catch (e) {
      if (!(e instanceof DOMException && e.name === 'AbortError'))
        tell('Не удалось отправить. Сохрани картинку.');
    }
  }
  return (
    <div className="pilot-card">
      {asset ? <img src={asset.url} alt={data.text} /> : <p>{data.text}</p>}
      {native && (
        <button className="primary-button" onClick={() => void send()}>
          Поделиться
        </button>
      )}
      {asset && (
        <a className="pilot-add" href={asset.url} download="loop-test-payout.png">
          Сохранить картинку
        </a>
      )}
      {status && <p role="status">{status}</p>}
    </div>
  );
}
