const DERIV_WS_URL = "wss://ws.derivws.com/websockets/v3?app_id=1089";
const BRAND_NAME = "J FX 📉 GLOBAL TRADES SITE";
const BLOODLINE_SEC = 60;
const MAX_RUNS = 6;

const TICK_MARKETS = [
    { symbol: 'R_10',    name: 'Volatility 10',      pip: 3, base: 6321.456 },
    { symbol: 'R_25',    name: 'Volatility 25',      pip: 3, base: 3120.104 },
    { symbol: 'R_50',    name: 'Volatility 50',      pip: 3, base: 2450.752 },
    { symbol: 'R_75',    name: 'Volatility 75',      pip: 3, base: 8940.208 },
    { symbol: 'R_100',   name: 'Volatility 100',     pip: 3, base: 4120.905 },
    { symbol: '1HZ10V',  name: 'Volatility 10 (1s)', pip: 2, base: 9452.18  },
    { symbol: '1HZ25V',  name: 'Volatility 25 (1s)', pip: 2, base: 5320.44  },
    { symbol: '1HZ50V',  name: 'Volatility 50 (1s)', pip: 2, base: 48912.36 },
    { symbol: '1HZ75V',  name: 'Volatility 75 (1s)', pip: 2, base: 12450.82 },
    { symbol: '1HZ100V', name: 'Volatility 100 (1s)',pip: 2, base: 1428.64  },
    { symbol: 'JD50',    name: 'Jump 50 Index',      pip: 2, base: 3420.16  },
    { symbol: 'JD100',   name: 'Jump 100 Index',     pip: 2, base: 8940.28  }
];

let activeSymbol = 'R_75';
let ticksBySymbol = {};
let digitsBySymbol = {};
let evalBySymbol = {};
let logs = [];
let lastTickAt = 0;
let lastAlertKey = {};

let session = {
    runs: 0,
    wins: 0,
    losses: 0,
    streak: 0,
    stopOnLoss: true
};

let blTimer = null;
let blElapsed = 0;

function timeNow() {
    return new Date().toLocaleTimeString('en-GB', { hour12: false });
}

function drawRiseFallGraphic(canvasId, ticks, phase = 0) {
    const canvas = document.getElementById(canvasId);
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const w = canvas.width;
    const h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    const sample = (ticks && ticks.length >= 2)
        ? ticks.slice(-24)
        : Array.from({ length: 24 }, (_, i) => 100 + Math.sin(i * 0.55 + phase) * 3.2);

    let minV = Math.min(...sample);
    let maxV = Math.max(...sample);
    if (maxV === minV) maxV = minV + 1;

    const toY = (v) => h - 10 - ((v - minV) / (maxV - minV)) * (h - 20);
    const stepX = (w - 20) / Math.max(1, sample.length - 1);

    for (let i = 1; i < sample.length; i++) {
        const x1 = 10 + (i - 1) * stepX;
        const y1 = toY(sample[i - 1]);
        const x2 = 10 + i * stepX;
        const y2 = toY(sample[i]);
        const isRise = sample[i] >= sample[i - 1];

        ctx.strokeStyle = isRise ? '#00ff88' : '#f43f5e';
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();

        ctx.fillStyle = isRise ? '#00ff88' : '#f43f5e';
        ctx.beginPath();
        ctx.arc(x2, y2, 2.5, 0, Math.PI * 2);
        ctx.fill();
    }
}

function addLog(tag, text, tone = 'cyan') {
    logs.unshift({ time: timeNow(), tag, text, tone });
    if (logs.length > 150) logs.pop();
    renderLogs();
}

function renderLogs() {
    const box = document.getElementById('bloodline-log-box');
    if (!box) return;
    if (!logs.length) {
        box.innerHTML = `<div class="text-slate-500">No ${BRAND_NAME} 1M bloodline entries yet.</div>`;
        return;
    }
    box.innerHTML = logs.map(item => {
        const dirGraphic = item.tone === 'green' ? '▲ RISE' : item.tone === 'rose' ? '▼ FALL' : '◆ 1M';
        const cls = item.tone === 'green'
            ? 'text-fxgreen border-fxgreen/40 bg-emerald-950/70'
            : item.tone === 'rose'
                ? 'text-rose-300 border-rose-500/40 bg-rose-950/70'
                : 'text-cyan-300 border-cyan-500/30 bg-slate-900';
        return `
            <div class="p-2 rounded-lg bg-slate-900/85 border border-slate-800 flex items-start gap-2">
                <span class="text-slate-500 shrink-0">[${item.time}]</span>
                <span class="px-1.5 py-0.5 rounded border text-[9px] font-bold shrink-0 ${cls}">${dirGraphic} • ${item.tag}</span>
                <span class="text-slate-200 break-words"><strong>${BRAND_NAME}</strong>: ${item.text}</span>
            </div>
        `;
    }).join('');
}

function clearLogs() {
    logs = [];
    addLog('1M-LOG', 'Cleared 1M bloodline log.', 'cyan');
}

function copyLogs() {
    const out = logs.slice().reverse().map(x => `[${x.time}] [${BRAND_NAME}] [${x.tag}] ${x.text}`).join('\n');
    navigator.clipboard?.writeText(out);
    alert(`${BRAND_NAME} 1M Bloodline Log copied.`);
}

function parseLastDigit(quote, pip) {
    const n = Number(quote);
    if (isNaN(n)) return 0;
    const s = n.toFixed(pip);
    const ch = s.charAt(s.length - 1);
    return /\d/.test(ch) ? Number(ch) : 0;
}

function seedInitialTicks() {
    TICK_MARKETS.forEach(m => {
        const arr = [];
        const digs = [];
        let p = m.base;
        const step = Math.pow(10, -m.pip) * 4;
        for (let i = 0; i < 60; i++) {
            p = Math.max(Math.pow(10, -m.pip) * 10, p + (Math.random() - 0.5) * step);
            arr.push(Number(p.toFixed(m.pip)));
            digs.push(parseLastDigit(p, m.pip));
        }
        ticksBySymbol[m.symbol] = arr;
        digitsBySymbol[m.symbol] = digs;
    });
}

function updateBloodlineUi() {
    const pct = Math.min(100, Math.round((blElapsed / BLOODLINE_SEC) * 100));
    const rem = Math.max(0, BLOODLINE_SEC - blElapsed);
    const mm = String(Math.floor(rem / 60)).padStart(2, '0');
    const ss = String(rem % 60).padStart(2, '0');

    const cd = document.getElementById('bl-countdown');
    const bar = document.getElementById('bl-bar');
    const pctEl = document.getElementById('bl-pct');
    const msg = document.getElementById('bl-status-msg');

    if (cd) cd.innerText = `${mm}:${ss} / 1M`;
    if (bar) bar.style.width = `${pct}%`;
    if (pctEl) pctEl.innerText = `${pct}%`;
    if (msg) {
        msg.innerText = `${BRAND_NAME} • 1M Bloodline calibrating Rise/Fall ticks & digits (${pct}%)...`;
    }
    drawRiseFallGraphic('loader-rf-graphic', ticksBySymbol[activeSymbol], blElapsed * 0.4);
}

function skipBloodlineOverlay() {
    if (blTimer) {
        clearInterval(blTimer);
        blTimer = null;
    }
    blElapsed = BLOODLINE_SEC;
    updateBloodlineUi();
    document.getElementById('bloodline-overlay')?.classList.add('hidden');
    addLog('1M-READY', '1-minute Rise & Fall bloodline ready.', 'green');
    evaluateAll();
}

function startBloodline60s() {
    if (blTimer) clearInterval(blTimer);
    blElapsed = 0;
    document.getElementById('bloodline-overlay')?.classList.remove('hidden');
    addLog('1M-LOAD', 'Started 60s (1m) Rise & Fall bloodline load.', 'rose');
    updateBloodlineUi();
    blTimer = setInterval(() => {
        blElapsed += 1;
        updateBloodlineUi();
        if (blElapsed >= BLOODLINE_SEC) skipBloodlineOverlay();
    }, 1000);
}

function onTick(symbol, quote, pipSize) {
    const asset = TICK_MARKETS.find(m => m.symbol === symbol);
    if (!asset) return;
    const price = Number(quote);
    if (isNaN(price)) return;

    const pip = typeof pipSize === 'number' && !isNaN(pipSize) ? pipSize : asset.pip;
    lastTickAt = Date.now();

    ticksBySymbol[symbol].push(price);
    if (ticksBySymbol[symbol].length > 100) ticksBySymbol[symbol].shift();

    const d = parseLastDigit(price, pip);
    digitsBySymbol[symbol].push(d);
    if (digitsBySymbol[symbol].length > 80) digitsBySymbol[symbol].shift();

    evaluateAll();
}

function connectWs() {
    try {
        const ws = new WebSocket(DERIV_WS_URL);
        ws.onopen = () => {
            updateWsBadge();
            addLog('WS-LIVE', 'Connected to live Deriv tick feed.', 'green');
            TICK_MARKETS.forEach((m, i) => {
                setTimeout(() => {
                    if (ws.readyState === WebSocket.OPEN) {
                        ws.send(JSON.stringify({
                            ticks_history: m.symbol,
                            style: 'ticks',
                            count: 60,
                            end: 'latest',
                            subscribe: 1
                        }));
                    }
                }, i * 35);
            });
        };
        ws.onmessage = (ev) => {
            try {
                const msg = JSON.parse(ev.data);
                if (msg.msg_type === 'tick' && msg.tick) {
                    onTick(msg.tick.symbol, msg.tick.quote, msg.tick.pip_size);
                } else if (msg.msg_type === 'history' && msg.history && msg.echo_req?.ticks_history) {
                    const sym = msg.echo_req.ticks_history;
                    (msg.history.prices || []).slice(-60).forEach(q => onTick(sym, q, msg.pip_size));
                }
            } catch (e) {}
        };
        ws.onclose = () => {
            updateWsBadge();
            setTimeout(connectWs, 3500);
        };
    } catch (e) {
        setTimeout(connectWs, 3500);
    }
}

function updateWsBadge() {
    const badge = document.getElementById('ws-badge');
    if (!badge) return;
    const live = lastTickAt && (Date.now() - lastTickAt < 20000);
    badge.innerText = live ? 'LIVE • J FX 1M' : 'RECONNECTING...';
    badge.className = live
        ? 'px-2.5 py-1 rounded-lg bg-emerald-950/80 border border-fxgreen/50 text-fxgreen font-bold'
        : 'px-2.5 py-1 rounded-lg bg-amber-950/80 border border-gold/40 text-gold font-bold';
}

function recordRunOutcome(outcome) {
    if (session.runs >= MAX_RUNS) {
        addLog('6-RUN CAP', `Already at ${MAX_RUNS}/${MAX_RUNS} runs. Reset session to continue.`, 'rose');
        evaluateAll();
        return;
    }

    session.runs += 1;
    if (outcome === 'WIN') {
        session.wins += 1;
        session.streak = session.streak >= 0 ? session.streak + 1 : 1;
        addLog('RUN WIN', `Run ${session.runs}/${MAX_RUNS} on ${activeSymbol}: WIN (${session.wins}W - ${session.losses}L).`, 'green');
    } else {
        session.losses += 1;
        session.streak = -1;
        addLog('RUN LOSS', `Run ${session.runs}/${MAX_RUNS} on ${activeSymbol}: LOSS (${session.wins}W - ${session.losses}L).`, 'rose');
    }

    if (session.runs >= MAX_RUNS) {
        addLog('STOP SESSION', `Completed ${MAX_RUNS} runs (${session.wins}W / ${session.losses}L). Stop now.`, 'rose');
    } else if (session.stopOnLoss && outcome === 'LOSS') {
        addLog('STOP ON LOSS', 'Stop-on-Loss active after a loss. Stop now.', 'rose');
    }

    evaluateAll();
}

function resetSixRunSession() {
    session = {
        runs: 0,
        wins: 0,
        losses: 0,
        streak: 0,
        stopOnLoss: Boolean(document.getElementById('stop-on-loss-chk')?.checked)
    };
    addLog('SESSION RESET', `Started fresh 6-run cycle (0/${MAX_RUNS}).`, 'cyan');
    evaluateAll();
}

function evaluateAll() {
    updateWsBadge();
    session.stopOnLoss = Boolean(document.getElementById('stop-on-loss-chk')?.checked);

    document.getElementById('run-counter-badge').innerText = `RUN ${session.runs} / ${MAX_RUNS}`;
    document.getElementById('stat-wins').innerText = String(session.wins);
    document.getElementById('stat-losses').innerText = String(session.losses);
    document.getElementById('stat-streak').innerText = session.streak >= 0 ? `${session.streak}W` : `${Math.abs(session.streak)}L`;

    TICK_MARKETS.forEach(asset => {
        const res = OneTickSixRunEngine.evaluateTickMarket({
            asset,
            ticks: ticksBySymbol[asset.symbol] || [],
            digits: digitsBySymbol[asset.symbol] || [],
            sessionState: session
        });
        evalBySymbol[asset.symbol] = res;

        if (res.isReady) {
            const k = `${res.direction}-${res.entryDigit}-${session.runs + 1}`;
            if (lastAlertKey[asset.symbol] !== k) {
                lastAlertKey[asset.symbol] = k;
                addLog(
                    '1T SIGNAL',
                    `${asset.symbol} ${res.direction} (1 Tick) • Confirm Digit ${res.entryDigit} • Run ${session.runs + 1}/${MAX_RUNS}`,
                    res.direction === 'RISE' ? 'green' : 'rose'
                );
            }
        }
    });

    renderMarkets();
    renderTicket();
    drawRiseFallGraphic('log-rf-graphic', ticksBySymbol[activeSymbol], session.runs);
}

function renderMarkets() {
    const wrap = document.getElementById('market-rows');
    const badge = document.getElementById('ready-count-badge');
    if (!wrap) return;

    const list = TICK_MARKETS.map(a => ({ a, r: evalBySymbol[a.symbol] }))
        .filter(x => Boolean(x.r))
        .sort((x, y) => (y.r.isReady - x.r.isReady) || (y.r.quality - x.r.quality));

    if (badge) badge.innerText = `${list.filter(x => x.r.isReady).length} READY`;

    wrap.innerHTML = '';
    list.forEach(({ a, r }) => {
        const selected = a.symbol === activeSymbol;
        const dirCls = r.direction === 'RISE' ? 'text-fxgreen' : 'text-rose-400';
        const pill = r.isReady
            ? `<span class="text-[9px] px-2 py-0.5 rounded bg-emerald-500 text-slate-950 font-black">1T READY</span>`
            : `<span class="text-[9px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-300">${r.quality}%</span>`;

        const el = document.createElement('div');
        el.onclick = () => {
            activeSymbol = a.symbol;
            renderMarkets();
            renderTicket();
            drawRiseFallGraphic('log-rf-graphic', ticksBySymbol[activeSymbol], session.runs);
        };
        el.className = `cursor-pointer p-2.5 rounded-xl border transition ${
            selected ? 'bg-emerald-950/50 border-fxgreen' : 'bg-slate-900/90 border-slate-800 hover:border-slate-700'
        }`;
        el.innerHTML = `
            <div class="flex justify-between items-center">
                <span class="font-black text-xs text-white">${a.symbol}</span>
                ${pill}
            </div>
            <div class="flex justify-between items-center text-[10px] mt-1">
                <span class="${dirCls} font-bold">${r.direction} (1 Tick)</span>
                <span class="text-gold font-bold">Digit ${r.entryDigit}</span>
            </div>
        `;
        wrap.appendChild(el);
    });
}

function renderTicket() {
    const asset = TICK_MARKETS.find(m => m.symbol === activeSymbol) || TICK_MARKETS[3];
    const r = evalBySymbol[asset.symbol];
    if (!r) return;

    const card = document.getElementById('tick-ticket');
    const banner = document.getElementById('ticket-banner');
    const bTitle = document.getElementById('ticket-banner-title');
    const bSub = document.getElementById('ticket-banner-sub');

    if (r.sessionStopped) {
        card.className = 'bg-slate-950/95 border-2 border-rose-500 rounded-2xl p-4 sm:p-5 space-y-4 font-mono shadow-xl';
        banner.className = 'rounded-xl px-4 py-3 border border-rose-500 bg-rose-950/80 flex flex-wrap items-center justify-between gap-2';
        bTitle.innerText = 'STOP TRADING NOW • SESSION LIMIT REACHED';
        bTitle.className = 'text-xs sm:text-sm font-black uppercase tracking-wider text-rose-300';
        bSub.innerText = r.reason || 'Reset session to start a new 6-run cycle';
    } else if (r.isReady) {
        card.className = 'bg-slate-950/95 border-2 border-fxgreen rounded-2xl p-4 sm:p-5 space-y-4 font-mono shadow-[0_0_28px_rgba(0,255,136,0.2)]';
        banner.className = 'rounded-xl px-4 py-3 border border-fxgreen bg-emerald-950/80 flex flex-wrap items-center justify-between gap-2';
        bTitle.innerText = `1-TICK SIGNAL READY • ${r.direction} (${r.contract}) ON DIGIT ${r.entryDigit}`;
        bTitle.className = 'text-xs sm:text-sm font-black uppercase tracking-wider text-fxgreen glow-green';
        bSub.innerText = `Run ${session.runs + 1} of ${MAX_RUNS} • 1 Tick Only`;
    } else {
        card.className = 'bg-slate-950/95 border-2 border-slate-700 rounded-2xl p-4 sm:p-5 space-y-4 font-mono shadow-xl';
        banner.className = 'rounded-xl px-4 py-3 border border-slate-700 bg-slate-900 flex flex-wrap items-center justify-between gap-2';
        bTitle.innerText = 'WATCHING TICKS • AWAITING 1-TICK SETUP';
        bTitle.className = 'text-xs sm:text-sm font-black uppercase tracking-wider text-gold';
        bSub.innerText = r.reason || 'Checking tick & digit alignment';
    }

    document.getElementById('t-market-name').innerText = `${asset.name} (${asset.symbol})`;
    const dPill = document.getElementById('t-direction-pill');
    dPill.innerText = `${r.direction} (${r.contract})`;
    dPill.className = r.direction === 'RISE'
        ? 'text-xs font-black px-3 py-1 rounded-lg bg-emerald-500 text-slate-950'
        : 'text-xs font-black px-3 py-1 rounded-lg bg-rose-500 text-white';

    document.getElementById('t-conf-score').innerText = `QUALITY: ${r.quality}%`;
    document.getElementById('t-run-slot').innerText = `Next Slot: Run ${Math.min(MAX_RUNS, session.runs + 1)} of ${MAX_RUNS}`;

    document.getElementById('t-box-contract').innerText = `${r.direction} • 1 Tick`;
    document.getElementById('t-box-run').innerText = `Run ${session.runs}/${MAX_RUNS} (${session.wins}W / ${session.losses}L)`;

    document.getElementById('t-box-digit').innerText = `Digit ${r.entryDigit}`;
    document.getElementById('t-box-digit-set').innerText = `Set: ${r.targetSet.join(', ')}`;

    document.getElementById('t-box-tick-move').innerText = `${r.prevTick.toFixed(r.pip)} → ${r.lastTick.toFixed(r.pip)}`;
    document.getElementById('t-box-tick-dir').innerText = r.lastTick > r.prevTick ? 'Tick Up (+)' : r.lastTick < r.prevTick ? 'Tick Down (-)' : 'Flat';

    document.getElementById('t-box-rsi-adx').innerText = `RSI ${r.rsiVal} • ADX ${r.adxVal}`;
    document.getElementById('t-box-ema').innerText = `EMA(9): ${r.ema9.toFixed(r.pip)}`;

    const last12 = (digitsBySymbol[asset.symbol] || []).slice(-12);
    const strip = document.getElementById('t-digit-strip');
    if (strip) {
        strip.innerHTML = last12.map(d => {
            const isTarget = r.targetSet.includes(d);
            const isEntry = d === r.entryDigit;
            const cls = isEntry
                ? 'bg-emerald-500 text-slate-950 border-fxgreen ring-2 ring-fxgreen/70'
                : isTarget
                    ? 'bg-emerald-950 text-fxgreen border-fxgreen/50'
                    : 'bg-slate-950 text-slate-400 border-slate-700';
            return `<span class="w-6 h-6 rounded-md border flex items-center justify-center text-[11px] font-black ${cls}">${d}</span>`;
        }).join('');
    }
}

function nextMarket() {
    const idx = TICK_MARKETS.findIndex(m => m.symbol === activeSymbol);
    activeSymbol = TICK_MARKETS[(idx + 1) % TICK_MARKETS.length].symbol;
    renderMarkets();
    renderTicket();
    drawRiseFallGraphic('log-rf-graphic', ticksBySymbol[activeSymbol], session.runs);
}

function copyOneTickSignal() {
    const asset = TICK_MARKETS.find(m => m.symbol === activeSymbol) || TICK_MARKETS[3];
    const r = evalBySymbol[asset.symbol];
    if (!r) return;
    const txt = [
        `${BRAND_NAME} • 1-TICK SIGNAL (${asset.name} / ${asset.symbol})`,
        `Contract: ${r.direction} (${r.contract}) | Duration: 1 Tick | Run: ${session.runs + 1}/${MAX_RUNS}`,
        `Confirm Entry Digit Before Execution: ${r.entryDigit} (Target Set: [${r.targetSet.join(', ')}])`,
        `Last Tick: ${r.lastTick.toFixed(r.pip)} | RSI: ${r.rsiVal} | ADX: ${r.adxVal} | Quality: ${r.quality}%`
    ].join('\n');
    navigator.clipboard?.writeText(txt);
    addLog('COPIED', `Copied 1-tick ${asset.symbol} ${r.direction} (Digit ${r.entryDigit}).`, 'cyan');
    alert(`Copied:\n\n${txt}`);
}

function boot() {
    seedInitialTicks();
    renderLogs();
    evaluateAll();
    connectWs();
    startBloodline60s();
    setInterval(updateWsBadge, 4000);
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
} else {
    boot();
}
