class OneTickSixRunEngine {
    static getPip(asset) {
        return typeof asset.pip === 'number' && !isNaN(asset.pip) ? asset.pip : 3;
    }

    static ema(values, period) {
        if (!Array.isArray(values) || values.length === 0) return 0;
        const k = 2 / (period + 1);
        let cur = values[0];
        for (let i = 1; i < values.length; i++) {
            cur = values[i] * k + cur * (1 - k);
        }
        return cur;
    }

    static rsi(closes, period = 14) {
        if (!Array.isArray(closes) || closes.length < period + 1) return 50.0;
        const slice = closes.slice(-period - 1);
        let gains = 0;
        let losses = 0;
        for (let i = 1; i < slice.length; i++) {
            const diff = slice[i] - slice[i - 1];
            if (diff > 0) gains += diff;
            else losses += Math.abs(diff);
        }
        const avgG = gains / period;
        const avgL = losses / period;
        if (avgL === 0) return avgG === 0 ? 50.0 : 100.0;
        const rs = avgG / avgL;
        return Number((100 - (100 / (1 + rs))).toFixed(1));
    }

    static adxApprox(closes, period = 14) {
        if (!Array.isArray(closes) || closes.length < period + 2) return 26.0;
        const recent = closes.slice(-period - 1);
        let upSum = 0;
        let dnSum = 0;
        let rangeSum = 0;
        for (let i = 1; i < recent.length; i++) {
            const d = recent[i] - recent[i - 1];
            if (d > 0) upSum += d;
            else dnSum += Math.abs(d);
            rangeSum += Math.max(Math.abs(d), 0.0001);
        }
        const directional = (Math.abs(upSum - dnSum) / rangeSum) * 100;
        return Number(Math.min(80, Math.max(12, directional + 18)).toFixed(1));
    }

    static evaluateTickMarket({ asset, ticks, digits, sessionState }) {
        const pip = this.getPip(asset);
        const list = ticks.length >= 2 ? ticks : [asset.base * 0.9999, asset.base];
        const prevTick = list[list.length - 2];
        const lastTick = list[list.length - 1];
        const tickDelta = lastTick - prevTick;

        const ema9 = this.ema(list.slice(-40), 9);
        const ema21 = this.ema(list.slice(-60), 21);
        const rsiVal = this.rsi(list, 14);
        const adxVal = this.adxApprox(list, 14);

        const direction = (tickDelta > 0 || (tickDelta === 0 && ema9 >= ema21)) ? 'RISE' : 'FALL';
        const contract = direction === 'RISE' ? 'CALL' : 'PUT';

        const targetSet = direction === 'RISE' ? [1, 3, 5, 7, 9] : [0, 2, 4, 6, 8];
        const counts = Array(10).fill(0);
        digits.slice(-24).forEach(d => {
            if (typeof d === 'number' && d >= 0 && d <= 9) counts[d]++;
        });

        let entryDigit = targetSet[0];
        let bestCount = -1;
        targetSet.forEach(d => {
            if (counts[d] > bestCount) {
                bestCount = counts[d];
                entryDigit = d;
            }
        });

        const last3 = digits.slice(-3);
        const matchesInLast3 = last3.filter(d => targetSet.includes(d)).length;
        const digitConfirmed = last3.length >= 2 && matchesInLast3 >= 2;

        const tickAligned = direction === 'RISE' ? lastTick > prevTick : lastTick < prevTick;
        const rsiOk = direction === 'RISE' ? (rsiVal > 50 && rsiVal < 72) : (rsiVal < 50 && rsiVal > 28);
        const adxOk = adxVal >= 22;

        let quality = 45;
        if (tickAligned) quality += 20;
        if (rsiOk) quality += 15;
        if (adxOk) quality += 10;
        if (digitConfirmed) quality += 10;
        quality = Math.min(99, quality);

        const sessionStopped = sessionState.runs >= 6 || (sessionState.stopOnLoss && sessionState.losses > 0);
        let reason = null;
        if (sessionState.runs >= 6) reason = '6-Run cap reached — stop session';
        else if (sessionState.stopOnLoss && sessionState.losses > 0) reason = 'Loss hit — Stop-on-Loss active';
        else if (!tickAligned) reason = direction === 'RISE' ? 'Wait for upward tick' : 'Wait for downward tick';
        else if (!digitConfirmed) reason = `Wait for 2/3 digits in [${targetSet.join(',')}]`;

        const isReady = !sessionStopped && !reason && quality >= 75;

        return {
            pip,
            prevTick,
            lastTick,
            direction,
            contract,
            targetSet,
            entryDigit,
            last3,
            matchesInLast3,
            digitConfirmed,
            ema9,
            rsiVal,
            adxVal,
            quality,
            isReady,
            sessionStopped,
            reason
        };
    }
}
