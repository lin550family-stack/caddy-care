import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DATA_PATH = path.resolve(__dirname, '../web/data/caddy-data.json');

const args = new Set(process.argv.slice(2));
const isDryRun = args.has('--dry-run');
const isForce = args.has('--force') || process.env.FORCE_SEND === 'true';

function getTaipeiTodayIso() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Taipei',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(new Date());
  const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  return `${map.year}-${map.month}-${map.day}`;
}

function addOneYearIso(isoDate) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(isoDate || '').trim());
  if (!m) {
    throw new Error(`無效的機油保養日期格式：${isoDate}`);
  }
  const year = Number(m[1]) + 1;
  const month = Number(m[2]);
  const day = Number(m[3]);
  const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const safeDay = Math.min(day, lastDay);
  return `${year}-${String(month).padStart(2, '0')}-${String(safeDay).padStart(2, '0')}`;
}

function findLatestOilService(data) {
  let latestDate = null;
  let latestKm = null;
  let shop = '致元';

  const oilSchedule = Array.isArray(data.schedules)
    ? data.schedules.find((s) => s.id === 'sch-oil' || String(s.name || '').includes('機油'))
    : null;
  if (oilSchedule && oilSchedule.lastDate) {
    latestDate = oilSchedule.lastDate;
    latestKm = oilSchedule.lastKm ?? null;
    if (oilSchedule.shop) shop = oilSchedule.shop;
  }

  if (Array.isArray(data.records)) {
    const oilRecords = data.records
      .filter((r) => /機油|換油/.test(String(r.item || '')) && /^\d{4}-\d{2}-\d{2}$/.test(String(r.date || '')))
      .sort((a, b) => b.date.localeCompare(a.date));
    if (oilRecords.length > 0 && (!latestDate || oilRecords[0].date > latestDate)) {
      latestDate = oilRecords[0].date;
      latestKm = oilRecords[0].km ?? latestKm;
      if (oilRecords[0].shop) shop = oilRecords[0].shop;
    }
  }

  if (!latestDate) {
    throw new Error('在 caddy-data.json 中找不到機油保養紀錄');
  }

  return {
    vehicleName: data?.vehicle?.name || 'VW Caddy',
    lastOilDate: latestDate,
    lastOilKm: latestKm,
    notifyDate: addOneYearIso(latestDate),
    shop
  };
}

function buildLineMessage(info, isTest) {
  const kmText = info.lastOilKm !== null && info.lastOilKm !== undefined
    ? `${Number(info.lastOilKm).toLocaleString('zh-TW')} km`
    : '未記錄';
  const prefix = isTest ? '【測試推播】' : '';
  return [
    `${prefix}🚗 ${info.vehicleName} 機油保養通知（MY AI HELPER）`,
    '',
    `上次機油保養日期：${info.lastOilDate}`,
    `上次保養里程：${kmText}`,
    `滿一年通知日期：${info.notifyDate}`,
    `常用保養廠：${info.shop}`,
    '',
    '距離上次機油保養已滿 1 年，建議安排進廠更換機油與機油芯。',
    '📊 保養看板：https://lin550family-stack.github.io/caddy-care/'
  ].join('\n');
}

async function sendLinePush(token, userId, text) {
  const res = await fetch('https://api.line.me/v2/bot/message/push', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`
    },
    body: JSON.stringify({
      to: userId,
      messages: [{ type: 'text', text }]
    })
  });

  if (!res.ok) {
    const body = await res.text();
    throw new Error(`LINE API 回傳錯誤 (${res.status}): ${body}`);
  }
}

async function main() {
  const raw = fs.readFileSync(DATA_PATH, 'utf8');
  const data = JSON.parse(raw);
  const info = findLatestOilService(data);
  const today = process.env.OVERRIDE_TODAY || getTaipeiTodayIso();
  const isDueThisMonth = today.slice(0, 7) === info.notifyDate.slice(0, 7);

  console.log(`車輛：${info.vehicleName}`);
  console.log(`上次機油保養日期：${info.lastOilDate}`);
  console.log(`通知日期（+1年）：${info.notifyDate}`);
  console.log(`今天日期（台北）：${today}`);
  console.log(`本月是否為滿一年通知月份：${isDueThisMonth ? '是' : '否'}`);

  const messageText = buildLineMessage(info, isForce && !isDueThisMonth);

  if (isDryRun) {
    console.log('\n--- Dry Run 訊息預覽 ---');
    console.log(messageText);
    return;
  }

  if (!isDueThisMonth && !isForce) {
    console.log('本月尚未到達機油保養滿一年通知月份，本次不發送推播。');
    return;
  }

  const token = (process.env.LINE_CHANNEL_ACCESS_TOKEN || '').trim();
  const userId = (process.env.LINE_USER_ID || '').trim();
  if (!token || !userId) {
    throw new Error('缺少環境變數 LINE_CHANNEL_ACCESS_TOKEN 或 LINE_USER_ID，請先設定 GitHub Secrets。');
  }

  await sendLinePush(token, userId, messageText);
  console.log('已成功透過 MY AI HELPER 發送 LINE 機油保養通知！');
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
