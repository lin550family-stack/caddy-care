(() => {
  'use strict';

  const STORAGE_KEY = 'caddy_care_state_v1';
  const THEME_KEY = 'caddy_care_theme_v1';

  const SCHEDULE_CAT_MAP = {
    'sch-oil': '定期基礎保養',
    'sch-battery': '電瓶系統',
    'sch-brake-fluid': '煞車系統',
    'sch-cabin-filter': '濾芯耗材',
    'sch-air-filter': '濾芯耗材',
    'sch-coolant': '正時與冷卻',
    'sch-timing': '正時與冷卻',
    'sch-diesel-filter': '濾芯耗材',
    'sch-trans': '變速箱與傳動',
    'sch-tire': '輪胎與底盤'
  };

  const INFO_COPY = {
    total: {
      title: '累計總花費說明',
      body: '統計所有保養與維修明細總額（不含油資、稅金、保險與停車費）。原始 Excel 中已修正 21210313 與 202307010 日期錯字。'
    },
    perkm: {
      title: '每公里養護成本',
      body: '計算公式：累計總花費 ÷ 目前總里程。當您新增更高里程紀錄或手動調整里程時會即時重新計算。'
    },
    next12m: {
      title: '未來 12 個月預估預算',
      body: '依「保養預估」分頁中所有耗材的週期（時間或里程，先到為準）與您設定的年行駛公里數推算未來 365 天內到期項目的預估金額總和。'
    },
    yearly: {
      title: '年度費用走勢操作',
      body: '點擊任一年度長條可連動篩選下方「系統別」與「維修廠」分布；再次點擊可取消篩選。橘色長條代表歷年高支出年份。'
    },
    category: {
      title: '系統別費用歸納',
      body: '將原 Excel 中命名分散的同類耗材（如機油／機油0W-30、柴油濾清器／柴油芯、各類 ABS 感知器）合併至對應車輛系統統計。'
    },
    forecast: {
      title: '保養到期日推算方式',
      body: '若項目同時有里程與時間週期，取先到達者。里程型項目依「剩餘里程 ÷ (年行駛公里數 ÷ 365)」推算預估到期月份。'
    },
    backup: {
      title: '本機儲存與備份說明',
      body: '本看板為純前端 PWA，所有新增與修改皆儲存在瀏覽器本機（localStorage），不會上傳至任何第三方伺服器。換機或清除快取前請先匯出 JSON 備份。'
    }
  };

  let state = loadState();
  let selectedYear = null;
  let lastFocusedEl = null;

  function cloneSeed() {
    return JSON.parse(JSON.stringify(window.CADDY_SEED_DATA));
  }

  function normalizeState(raw) {
    const seed = cloneSeed();
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.records) || !Array.isArray(raw.schedules)) {
      return null;
    }
    const vRaw = raw.vehicle && typeof raw.vehicle === 'object' ? raw.vehicle : {};
    const kmVal = Number(vRaw.currentKm);
    const annVal = Number(vRaw.avgAnnualKm);
    const vehicle = {
      name: typeof vRaw.name === 'string' && vRaw.name.trim() ? vRaw.name.trim() : seed.vehicle.name,
      currentKm: Number.isFinite(kmVal) && kmVal >= 0 ? kmVal : seed.vehicle.currentKm,
      avgAnnualKm: Number.isFinite(annVal) && annVal >= 1000 ? annVal : seed.vehicle.avgAnnualKm,
      startYear: Number.isFinite(Number(vRaw.startYear)) ? Number(vRaw.startYear) : seed.vehicle.startYear,
      memoTitle: typeof vRaw.memoTitle === 'string' ? vRaw.memoTitle : seed.vehicle.memoTitle,
      memoBody: typeof vRaw.memoBody === 'string' ? vRaw.memoBody : seed.vehicle.memoBody
    };
    const records = raw.records
      .filter((r) => r && typeof r === 'object' && typeof r.item === 'string' && r.item.trim())
      .map((r, idx) => {
        const c = Number(r.cost);
        const k = r.km === null || r.km === undefined || r.km === '' ? null : Number(r.km);
        return {
          id: typeof r.id === 'string' && r.id ? r.id : `rec-imp-${idx + 1}`,
          date: typeof r.date === 'string' ? r.date : '',
          km: k !== null && Number.isFinite(k) && k >= 0 ? k : null,
          item: r.item.trim(),
          cost: Number.isFinite(c) && c >= 0 ? c : 0,
          kind: r.kind === '工項' ? '工項' : '耗材',
          shop: typeof r.shop === 'string' && r.shop.trim() ? r.shop.trim() : '未註明',
          category: typeof r.category === 'string' && r.category.trim() ? r.category.trim() : '其他工項',
          note: typeof r.note === 'string' ? r.note : ''
        };
      });
    const schedules = raw.schedules
      .filter((s) => s && typeof s === 'object' && typeof s.name === 'string' && s.name.trim())
      .map((s, idx) => ({
        id: typeof s.id === 'string' && s.id ? s.id : `sch-imp-${idx + 1}`,
        name: s.name.trim(),
        cycleType: s.cycleType || 'time',
        cycleKm: Number.isFinite(Number(s.cycleKm)) && Number(s.cycleKm) > 0 ? Number(s.cycleKm) : null,
        cycleMonths: Number.isFinite(Number(s.cycleMonths)) && Number(s.cycleMonths) > 0 ? Number(s.cycleMonths) : null,
        lastDate: typeof s.lastDate === 'string' ? s.lastDate : '',
        lastKm: s.lastKm !== null && s.lastKm !== undefined && Number.isFinite(Number(s.lastKm)) ? Number(s.lastKm) : null,
        estCost: Number.isFinite(Number(s.estCost)) && Number(s.estCost) >= 0 ? Number(s.estCost) : 0,
        shop: typeof s.shop === 'string' ? s.shop : '致元',
        category: typeof s.category === 'string' ? s.category : (SCHEDULE_CAT_MAP[s.id] || '定期基礎保養')
      }));
    return { vehicle, records, schedules };
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const normalized = normalizeState(JSON.parse(raw));
        if (normalized) return normalized;
      }
    } catch (e) {
      console.warn('Failed to load local state:', e);
    }
    return normalizeState(cloneSeed());
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
      showToast('儲存失敗：瀏覽器空間不足或已封鎖儲存');
    }
  }

  function fmtNT(n) {
    return 'NT$' + Math.round(n || 0).toLocaleString('zh-TW');
  }

  function fmtNum(n) {
    if (n === null || n === undefined || n === '' || !Number.isFinite(Number(n))) return '-';
    return Number(n).toLocaleString('zh-TW');
  }

  function escHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function todayIso() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function parseIsoDate(dateStr) {
    if (typeof dateStr !== 'string') return null;
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
    if (!m) return null;
    const dt = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
    return Number.isNaN(dt.getTime()) ? null : dt;
  }

  function addMonths(dateStr, months) {
    const base = parseIsoDate(dateStr);
    if (!base) return null;
    const targetMonthIndex = base.getMonth() + months;
    const targetYear = base.getFullYear() + Math.floor(targetMonthIndex / 12);
    const normalizedMonth = ((targetMonthIndex % 12) + 12) % 12;
    const lastDayOfTargetMonth = new Date(targetYear, normalizedMonth + 1, 0).getDate();
    const day = Math.min(base.getDate(), lastDayOfTargetMonth);
    return new Date(targetYear, normalizedMonth, day);
  }

  function computeSchedules() {
    const now = new Date();
    const kmRaw = Number(state.vehicle.currentKm);
    const currentKm = Number.isFinite(kmRaw) && kmRaw >= 0 ? kmRaw : 0;
    const annualRaw = Number(state.vehicle.avgAnnualKm);
    const annualKm = Number.isFinite(annualRaw) && annualRaw >= 1000 ? annualRaw : 10500;
    const dailyKm = annualKm / 365;

    return state.schedules.map((s) => {
      let dueByTime = null;
      let dueByKmDate = null;
      let nextKm = null;
      let remainKm = null;

      if (s.cycleMonths && s.lastDate) {
        dueByTime = addMonths(s.lastDate, s.cycleMonths);
      }
      if (s.cycleKm && s.lastKm !== null && s.lastKm !== undefined && Number.isFinite(Number(s.lastKm))) {
        nextKm = Number(s.lastKm) + Number(s.cycleKm);
        remainKm = nextKm - currentKm;
        const daysLeft = Math.round(remainKm / dailyKm);
        dueByKmDate = new Date(now.getTime() + daysLeft * 86400000);
      }

      let estDate = null;
      if (dueByTime && dueByKmDate) {
        estDate = dueByTime < dueByKmDate ? dueByTime : dueByKmDate;
      } else {
        estDate = dueByTime || dueByKmDate;
      }

      const daysUntil = estDate ? Math.round((estDate.getTime() - now.getTime()) / 86400000) : 9999;
      let status = 'ok';
      let statusText = '正常';
      if (daysUntil <= 0 || (remainKm !== null && remainKm <= 0)) {
        status = 'overdue';
        statusText = '已到期';
      } else if (daysUntil <= 60 || (remainKm !== null && remainKm <= 2500)) {
        status = 'soon';
        statusText = '即將到期';
      }

      const estMonth = estDate && !Number.isNaN(estDate.getTime())
        ? `${estDate.getFullYear()}/${String(estDate.getMonth() + 1).padStart(2, '0')}`
        : '-';

      return {
        ...s,
        nextKm,
        remainKm,
        estDate,
        estMonth,
        daysUntil,
        status,
        statusText
      };
    }).sort((a, b) => a.daysUntil - b.daysUntil);
  }

  function renderAll() {
    const computedSch = computeSchedules();
    const alertCnt = computedSch.filter((s) => s.status !== 'ok').length;

    document.getElementById('sidebar-car-name').textContent = state.vehicle.name;
    document.getElementById('sidebar-car-km').textContent = `${fmtNum(state.vehicle.currentKm)} km`;
    document.getElementById('topbar-km-pill').textContent = `${fmtNum(state.vehicle.currentKm)} km`;
    const alertBadge = document.getElementById('nav-alert-count');
    alertBadge.textContent = alertCnt;
    alertBadge.style.display = alertCnt > 0 ? 'inline-block' : 'none';

    renderOverview(computedSch);
    renderForecast(computedSch);
    renderRecordFilters();
    renderRecords();
  }

  function renderOverview(computedSch) {
    const records = state.records;
    const totalCost = records.reduce((acc, r) => acc + (Number(r.cost) || 0), 0);
    const partsCost = records.filter((r) => r.kind === '耗材').reduce((a, r) => a + (Number(r.cost) || 0), 0);
    const partsPct = totalCost > 0 ? (partsCost / totalCost) * 100 : 0;

    const validDates = records.map((r) => parseIsoDate(r.date)).filter(Boolean).sort((a, b) => a - b);
    const spanYears = validDates.length >= 2
      ? Math.max(1, (validDates[validDates.length - 1] - validDates[0]) / (365.25 * 86400000))
      : 1;
    const annualAvg = totalCost / spanYears;
    const perKm = state.vehicle.currentKm > 0 ? totalCost / state.vehicle.currentKm : 0;

    const next12Items = computedSch.filter((s) => s.daysUntil <= 365);
    const next12Sum = next12Items.reduce((a, s) => a + (Number(s.estCost) || 0), 0);

    document.getElementById('kpi-total').textContent = fmtNT(totalCost);
    document.getElementById('kpi-total-sub').textContent = `耗材 ${partsPct.toFixed(1)}%・共 ${records.length} 筆`;
    document.getElementById('kpi-per-km').textContent = `NT$${perKm.toFixed(2)}`;
    document.getElementById('kpi-per-km-sub').textContent = `累計 ${fmtNum(state.vehicle.currentKm)} km`;
    document.getElementById('kpi-annual').textContent = fmtNT(annualAvg);
    document.getElementById('kpi-annual-sub').textContent = `月均 ${fmtNT(annualAvg / 12)}`;
    document.getElementById('kpi-next12').textContent = fmtNT(next12Sum);
    document.getElementById('kpi-next12-sub').textContent = `預計 ${next12Items.length} 項保養`;

    document.getElementById('memo-title').textContent = state.vehicle.memoTitle || '進廠排查備忘';

    const byYear = {};
    records.forEach((r) => {
      const y = (r.date || '').slice(0, 4) || '未知';
      byYear[y] = (byYear[y] || 0) + (Number(r.cost) || 0);
    });
    const yearKeys = Object.keys(byYear).sort();
    const maxY = Math.max(1, ...Object.values(byYear));
    const yearlyEl = document.getElementById('yearly-chart');
    yearlyEl.innerHTML = yearKeys.length
      ? yearKeys.map((y) => {
          const cost = byYear[y];
          const w = Math.max(2, (cost / maxY) * 100);
          const isPeak = cost >= 25000;
          const isSel = selectedYear === y;
          return `
            <div class="bar-row ${isSel ? 'selected' : ''}" data-year="${escHtml(y)}" role="button" tabindex="0">
              <div class="tabular" style="font-weight:600;font-size:13px;">${escHtml(y)}</div>
              <div class="bar-track">
                <div class="bar-fill ${isPeak ? 'peak' : ''}" style="width:${w.toFixed(1)}%"></div>
              </div>
              <div class="bar-amount tabular">${fmtNT(cost)}</div>
            </div>
          `;
        }).join('')
      : '<div class="empty-state">尚無保養紀錄</div>';

    yearlyEl.querySelectorAll('.bar-row').forEach((row) => {
      const toggle = () => {
        const y = row.getAttribute('data-year');
        selectedYear = selectedYear === y ? null : y;
        renderOverview(computedSch);
      };
      row.addEventListener('click', toggle);
      row.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          toggle();
        }
      });
    });

    const clearBtn = document.getElementById('btn-clear-year');
    clearBtn.style.display = selectedYear ? 'inline-flex' : 'none';
    document.getElementById('cat-scope-pill').textContent = selectedYear ? `${selectedYear} 年` : '全部年度';

    const scoped = selectedYear
      ? records.filter((r) => (r.date || '').startsWith(selectedYear))
      : records;
    const scopedTotal = Math.max(1, scoped.reduce((a, r) => a + (Number(r.cost) || 0), 0));
    const uniqueVisits = new Set(scoped.map((r) => r.date)).size;
    document.getElementById('shop-visits-pill').textContent = `${uniqueVisits} 次進廠`;

    const byCat = {};
    scoped.forEach((r) => {
      const c = r.category || '其他工項';
      byCat[c] = (byCat[c] || 0) + (Number(r.cost) || 0);
    });
    const catEntries = Object.entries(byCat).sort((a, b) => b[1] - a[1]);
    const catEl = document.getElementById('category-list');
    catEl.innerHTML = catEntries.length
      ? catEntries.map(([name, val]) => {
          const pct = (val / scopedTotal) * 100;
          return `
            <div class="progress-row">
              <div class="progress-meta">
                <span>${escHtml(name)}</span>
                <span class="tabular" style="font-weight:600;">${fmtNT(val)} <span style="color:var(--muted);font-weight:400;">(${pct.toFixed(1)}%)</span></span>
              </div>
              <div class="progress-track">
                <div class="progress-fill" style="width:${Math.max(2, pct).toFixed(1)}%"></div>
              </div>
            </div>
          `;
        }).join('')
      : '<div class="empty-state">無資料</div>';

    const byShop = {};
    scoped.forEach((r) => {
      const s = r.shop || '未註明';
      if (!byShop[s]) byShop[s] = { cost: 0, visits: new Set() };
      byShop[s].cost += Number(r.cost) || 0;
      byShop[s].visits.add(r.date);
    });
    const shopEntries = Object.entries(byShop).sort((a, b) => b[1].cost - a[1].cost);
    const shopEl = document.getElementById('shop-list');
    shopEl.innerHTML = shopEntries.length
      ? shopEntries.map(([name, obj]) => {
          const pct = (obj.cost / scopedTotal) * 100;
          return `
            <div class="progress-row">
              <div class="progress-meta">
                <span>${escHtml(name)} <span style="color:var(--muted);font-size:12px;">(${obj.visits.size}次)</span></span>
                <span class="tabular" style="font-weight:600;">${fmtNT(obj.cost)} <span style="color:var(--muted);font-weight:400;">(${pct.toFixed(1)}%)</span></span>
              </div>
              <div class="progress-track">
                <div class="progress-fill" style="width:${Math.max(2, pct).toFixed(1)}%"></div>
              </div>
            </div>
          `;
        }).join('')
      : '<div class="empty-state">無資料</div>';
  }

  function renderForecast(computedSch) {
    const next12 = computedSch.filter((s) => s.daysUntil <= 365);
    const next24 = computedSch.filter((s) => s.daysUntil <= 730);
    const alerts = computedSch.filter((s) => s.status !== 'ok');

    document.getElementById('fc-12m').textContent = fmtNT(next12.reduce((a, s) => a + (Number(s.estCost) || 0), 0));
    document.getElementById('fc-12m-cnt').textContent = `${next12.length} 項到期`;
    document.getElementById('fc-24m').textContent = fmtNT(next24.reduce((a, s) => a + (Number(s.estCost) || 0), 0));
    document.getElementById('fc-24m-cnt').textContent = `${next24.length} 項到期`;
    document.getElementById('fc-alert-cnt').textContent = `${alerts.length} 項`;
    document.getElementById('fc-km-display').textContent = fmtNum(state.vehicle.currentKm);
    document.getElementById('fc-annual-km-display').textContent = `年均 ${fmtNum(state.vehicle.avgAnnualKm)} km`;

    const kmInput = document.getElementById('input-current-km');
    if (document.activeElement !== kmInput) {
      kmInput.value = state.vehicle.currentKm;
    }
    document.getElementById('lbl-current-km').textContent = `${fmtNum(state.vehicle.currentKm)} km`;
    const annInput = document.getElementById('input-annual-km');
    if (document.activeElement !== annInput) {
      annInput.value = state.vehicle.avgAnnualKm;
    }
    document.getElementById('lbl-annual-km').textContent = `${fmtNum(state.vehicle.avgAnnualKm)} km`;

    const grid = document.getElementById('schedule-grid');
    grid.innerHTML = computedSch.map((s) => {
      const pillCls = s.status === 'overdue' ? 'pill-danger' : s.status === 'soon' ? 'pill-warning' : 'pill-success';
      const remainKmStr = s.remainKm !== null
        ? (s.remainKm <= 0 ? `已超 ${fmtNum(Math.abs(s.remainKm))} km` : `剩 ${fmtNum(s.remainKm)} km`)
        : '依時間週期';
      const cycleText = [
        s.cycleKm ? `每 ${fmtNum(s.cycleKm)} km` : null,
        s.cycleMonths ? `每 ${s.cycleMonths} 個月` : null
      ].filter(Boolean).join(' / ');

      return `
        <div class="schedule-card ${s.status}">
          <div class="schedule-top">
            <div class="schedule-name">${escHtml(s.name)}</div>
            <span class="pill ${pillCls}">${s.statusText}</span>
          </div>
          <div class="schedule-metrics tabular">
            <div>
              <div class="m-label">預估到期</div>
              <div class="m-val">${escHtml(s.estMonth)}</div>
            </div>
            <div>
              <div class="m-label">里程距離</div>
              <div class="m-val">${escHtml(remainKmStr)}</div>
            </div>
            <div>
              <div class="m-label">預估費用</div>
              <div class="m-val">${fmtNT(s.estCost)}</div>
            </div>
          </div>
          <div class="schedule-foot">
            <span class="tabular">上次：${escHtml(s.lastDate || '-')}・${escHtml(cycleText)}</span>
            <button class="btn btn-sm" data-log-schedule="${escHtml(s.id)}">記錄保養</button>
          </div>
        </div>
      `;
    }).join('');

    grid.querySelectorAll('[data-log-schedule]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const sch = state.schedules.find((x) => x.id === btn.getAttribute('data-log-schedule'));
        if (sch) openRecordModal(null, sch);
      });
    });
  }

  function renderRecordFilters() {
    const yearSel = document.getElementById('filter-year');
    const catSel = document.getElementById('filter-cat');
    const shopSel = document.getElementById('filter-shop');

    const prevY = yearSel.value;
    const prevC = catSel.value;
    const prevS = shopSel.value;

    const years = Array.from(new Set(state.records.map((r) => (r.date || '').slice(0, 4)).filter(Boolean))).sort().reverse();
    const cats = Array.from(new Set(state.records.map((r) => r.category).filter(Boolean))).sort();
    const shops = Array.from(new Set(state.records.map((r) => r.shop).filter(Boolean))).sort();

    yearSel.innerHTML = '<option value="">全部年度</option>' + years.map((y) => `<option value="${escHtml(y)}">${escHtml(y)} 年</option>`).join('');
    catSel.innerHTML = '<option value="">全部分類</option>' + cats.map((c) => `<option value="${escHtml(c)}">${escHtml(c)}</option>`).join('');
    shopSel.innerHTML = '<option value="">全部維修廠</option>' + shops.map((s) => `<option value="${escHtml(s)}">${escHtml(s)}</option>`).join('');

    yearSel.value = prevY;
    catSel.value = prevC;
    shopSel.value = prevS;
  }

  function renderRecords() {
    const q = (document.getElementById('filter-search').value || '').trim().toLowerCase();
    const y = document.getElementById('filter-year').value;
    const c = document.getElementById('filter-cat').value;
    const s = document.getElementById('filter-shop').value;

    const filtered = state.records
      .filter((r) => {
        if (y && !(r.date || '').startsWith(y)) return false;
        if (c && r.category !== c) return false;
        if (s && r.shop !== s) return false;
        if (q) {
          const hay = `${r.item} ${r.shop} ${r.category} ${r.note || ''}`.toLowerCase();
          if (!hay.includes(q)) return false;
        }
        return true;
      })
      .sort((a, b) => (b.date || '').localeCompare(a.date || ''));

    const sum = filtered.reduce((acc, r) => acc + (Number(r.cost) || 0), 0);
    document.getElementById('records-summary-pill').textContent = `${filtered.length} 筆・${fmtNT(sum)}`;

    const tbody = document.getElementById('records-tbody');
    tbody.innerHTML = filtered.length
      ? filtered.map((r) => `
          <tr>
            <td>${escHtml(r.date)}</td>
            <td class="text-right">${fmtNum(r.km)}</td>
            <td style="font-weight:500;">${escHtml(r.item)}${r.note ? ` <span style="color:var(--muted);font-size:12px;">(${escHtml(r.note)})</span>` : ''}</td>
            <td><span class="pill pill-neutral">${escHtml(r.category)}</span></td>
            <td>${escHtml(r.shop)}</td>
            <td class="text-right" style="font-weight:600;">${fmtNT(r.cost)}</td>
            <td class="text-right">
              <button class="btn btn-sm" data-edit-id="${escHtml(r.id)}">編輯</button>
            </td>
          </tr>
        `).join('')
      : '<tr><td colspan="7" class="empty-state">找不到符合條件的保養紀錄</td></tr>';

    const mobList = document.getElementById('mobile-record-list');
    mobList.innerHTML = filtered.length
      ? filtered.map((r) => `
          <div class="record-card">
            <div class="record-card-top">
              <div class="record-card-title">${escHtml(r.item)}</div>
              <div class="record-card-cost tabular">${fmtNT(r.cost)}</div>
            </div>
            <div class="record-card-meta tabular">
              <span>${escHtml(r.date)}</span>
              <span>・</span>
              <span>${r.km !== null && r.km !== undefined ? fmtNum(r.km) + ' km' : '未記里程'}</span>
              <span class="pill pill-neutral">${escHtml(r.category)}</span>
              <span class="pill pill-primary">${escHtml(r.shop)}</span>
            </div>
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
              <span style="font-size:12px;color:var(--muted);">${escHtml(r.note || r.kind)}</span>
              <button class="btn btn-sm" data-edit-id="${escHtml(r.id)}">編輯</button>
            </div>
          </div>
        `).join('')
      : '<div class="card empty-state">找不到符合條件的保養紀錄</div>';

    document.querySelectorAll('[data-edit-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const rec = state.records.find((r) => r.id === btn.getAttribute('data-edit-id'));
        if (rec) openRecordModal(rec, null);
      });
    });
  }

  const VIEW_TITLES = {
    overview: '年度總覽',
    forecast: '保養預估',
    records: '歷史明細',
    data: '匯出入與設定'
  };

  function switchView(view) {
    document.querySelectorAll('.view-panel').forEach((el) => {
      el.classList.toggle('active', el.id === `view-${view}`);
    });
    document.querySelectorAll('[data-view]').forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-view') === view);
    });
    document.getElementById('topbar-title').textContent = VIEW_TITLES[view] || '年度總覽';
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  // Modal helpers with focus management & scroll lock
  const recordOverlay = document.getElementById('record-overlay');
  const infoOverlay = document.getElementById('info-overlay');

  function lockScroll() {
    document.body.style.overflow = 'hidden';
  }

  function unlockScrollIfNoneOpen() {
    if (!recordOverlay.classList.contains('open') && !infoOverlay.classList.contains('open')) {
      document.body.style.overflow = '';
    }
  }

  function openRecordModal(record, schedule) {
    lastFocusedEl = document.activeElement;
    const isEdit = Boolean(record);
    document.getElementById('record-dialog-title').textContent = isEdit ? '編輯保養紀錄' : '新增保養紀錄';
    document.getElementById('f-id').value = isEdit ? record.id : '';
    document.getElementById('f-schedule-id').value = schedule ? schedule.id : '';
    document.getElementById('f-date').value = isEdit ? record.date : todayIso();
    document.getElementById('f-km').value = isEdit ? (record.km ?? '') : (state.vehicle.currentKm ?? '');
    document.getElementById('f-item').value = isEdit ? record.item : (schedule ? schedule.name : '');
    document.getElementById('f-cost').value = isEdit ? record.cost : (schedule ? schedule.estCost : '');
    document.getElementById('f-kind').value = isEdit ? (record.kind || '耗材') : '耗材';
    document.getElementById('f-cat').value = isEdit
      ? (record.category || '定期基礎保養')
      : (schedule ? (schedule.category || SCHEDULE_CAT_MAP[schedule.id] || '定期基礎保養') : '定期基礎保養');
    document.getElementById('f-shop').value = isEdit ? (record.shop || '') : (schedule ? schedule.shop : '致元');
    document.getElementById('f-note').value = isEdit ? (record.note || '') : '';
    document.getElementById('btn-delete-record').style.display = isEdit ? 'inline-flex' : 'none';
    recordOverlay.classList.add('open');
    lockScroll();
    document.getElementById('f-item').focus();
  }

  function closeRecordModal() {
    recordOverlay.classList.remove('open');
    unlockScrollIfNoneOpen();
    if (lastFocusedEl && typeof lastFocusedEl.focus === 'function') {
      lastFocusedEl.focus();
      lastFocusedEl = null;
    }
  }

  function openInfoModal(title, body) {
    lastFocusedEl = document.activeElement;
    document.getElementById('info-dialog-title').textContent = title;
    document.getElementById('info-dialog-body').textContent = body;
    infoOverlay.classList.add('open');
    lockScroll();
    document.getElementById('btn-ok-info').focus();
  }

  function closeInfoModal() {
    infoOverlay.classList.remove('open');
    unlockScrollIfNoneOpen();
    if (lastFocusedEl && typeof lastFocusedEl.focus === 'function') {
      lastFocusedEl.focus();
      lastFocusedEl = null;
    }
  }

  let toastTimer = null;
  function showToast(msg) {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2400);
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', theme === 'dark' ? '#0b1120' : '#2563eb');
    }
    const iconEl = document.getElementById('icon-theme');
    if (iconEl) {
      iconEl.innerHTML = theme === 'dark'
        ? '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/>'
        : '<path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/>';
    }
    try { localStorage.setItem(THEME_KEY, theme); } catch (_) {}
  }

  function initTheme() {
    let saved = null;
    try {
      saved = localStorage.getItem(THEME_KEY);
    } catch (_) {}
    if (saved === 'dark' || saved === 'light') {
      applyTheme(saved);
    } else if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
      applyTheme('dark');
    } else {
      applyTheme('light');
    }
  }

  function csvCell(val) {
    let s = String(val ?? '');
    if (/^[=+\-@\t\r]/.test(s)) {
      s = "'" + s;
    }
    return `"${s.replace(/"/g, '""')}"`;
  }

  function exportCsv() {
    const header = ['日期', '公里數', '項目名稱', '金額', '類型', '分類', '維修廠', '備註'];
    const lines = [header.join(',')];
    const sorted = [...state.records].sort((a, b) => (a.date || '').localeCompare(b.date || ''));
    sorted.forEach((r) => {
      const row = [r.date, r.km ?? '', r.item, r.cost, r.kind, r.category, r.shop, r.note || ''].map(csvCell);
      lines.push(row.join(','));
    });
    const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
    triggerDownload(blob, `caddy-maintenance-${todayIso()}.csv`);
    showToast('已匯出 Excel 相容 CSV 檔');
  }

  function exportJson() {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    triggerDownload(blob, `caddy-backup-${todayIso()}.json`);
    showToast('已匯出完整 JSON 備份');
  }

  function triggerDownload(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function bindEvents() {
    document.querySelectorAll('[data-view]').forEach((btn) => {
      btn.addEventListener('click', () => switchView(btn.getAttribute('data-view')));
    });

    ['btn-sidebar-add', 'btn-topbar-add', 'btn-fab-add'].forEach((id) => {
      document.getElementById(id).addEventListener('click', () => openRecordModal(null, null));
    });

    document.getElementById('btn-close-record').addEventListener('click', closeRecordModal);
    document.getElementById('btn-cancel-record').addEventListener('click', closeRecordModal);
    recordOverlay.addEventListener('click', (e) => {
      if (e.target === recordOverlay) closeRecordModal();
    });

    document.getElementById('record-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const itemName = document.getElementById('f-item').value.trim();
      if (!itemName) {
        showToast('請輸入項目名稱');
        document.getElementById('f-item').focus();
        return;
      }

      const id = document.getElementById('f-id').value;
      const scheduleId = document.getElementById('f-schedule-id').value;
      const kmVal = document.getElementById('f-km').value.trim();
      const kmNum = kmVal === '' ? null : Number(kmVal);
      const validKm = kmNum !== null && Number.isFinite(kmNum) && kmNum >= 0 ? kmNum : null;

      const itemObj = {
        id: id || `rec-${Date.now()}`,
        date: document.getElementById('f-date').value,
        km: validKm,
        item: itemName,
        cost: Math.max(0, Number(document.getElementById('f-cost').value) || 0),
        kind: document.getElementById('f-kind').value,
        category: document.getElementById('f-cat').value,
        shop: document.getElementById('f-shop').value.trim() || '未註明',
        note: document.getElementById('f-note').value.trim()
      };

      if (id) {
        const idx = state.records.findIndex((r) => r.id === id);
        if (idx >= 0) state.records[idx] = itemObj;
      } else {
        state.records.push(itemObj);
      }

      if (validKm !== null && validKm > (Number(state.vehicle.currentKm) || 0)) {
        state.vehicle.currentKm = validKm;
      }

      if (scheduleId) {
        const sch = state.schedules.find((s) => s.id === scheduleId);
        if (sch) {
          if (!sch.lastDate || itemObj.date >= sch.lastDate) {
            sch.lastDate = itemObj.date;
          }
          if (validKm !== null && (sch.lastKm === null || validKm >= sch.lastKm)) {
            sch.lastKm = validKm;
          }
        }
      }

      saveState();
      closeRecordModal();
      renderAll();
      showToast(id ? '已更新保養紀錄' : '已新增保養紀錄');
    });

    document.getElementById('btn-delete-record').addEventListener('click', () => {
      const id = document.getElementById('f-id').value;
      if (!id) return;
      state.records = state.records.filter((r) => r.id !== id);
      saveState();
      closeRecordModal();
      renderAll();
      showToast('已刪除該筆紀錄');
    });

    document.getElementById('btn-clear-year').addEventListener('click', () => {
      selectedYear = null;
      renderAll();
    });

    document.getElementById('input-current-km').addEventListener('input', (e) => {
      const raw = e.target.value.trim();
      if (raw === '') return;
      const v = Number(raw);
      if (Number.isFinite(v) && v >= 0) {
        state.vehicle.currentKm = v;
        saveState();
        renderAll();
      }
    });

    document.getElementById('input-annual-km').addEventListener('input', (e) => {
      const v = Number(e.target.value);
      if (Number.isFinite(v) && v >= 1000) {
        state.vehicle.avgAnnualKm = v;
        saveState();
        renderAll();
      }
    });

    ['filter-search', 'filter-year', 'filter-cat', 'filter-shop'].forEach((id) => {
      document.getElementById(id).addEventListener('input', renderRecords);
      document.getElementById(id).addEventListener('change', renderRecords);
    });

    document.querySelectorAll('[data-info]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.getAttribute('data-info');
        if (INFO_COPY[key]) openInfoModal(INFO_COPY[key].title, INFO_COPY[key].body);
      });
    });

    document.getElementById('btn-open-memo').addEventListener('click', () => {
      openInfoModal(state.vehicle.memoTitle || '進廠排查備忘', state.vehicle.memoBody || '');
    });

    document.getElementById('btn-close-info').addEventListener('click', closeInfoModal);
    document.getElementById('btn-ok-info').addEventListener('click', closeInfoModal);
    infoOverlay.addEventListener('click', (e) => {
      if (e.target === infoOverlay) closeInfoModal();
    });

    const toggleTheme = () => {
      const cur = document.documentElement.getAttribute('data-theme');
      applyTheme(cur === 'dark' ? 'light' : 'dark');
    };
    document.getElementById('btn-theme').addEventListener('click', toggleTheme);
    document.getElementById('btn-toggle-theme-2').addEventListener('click', toggleTheme);

    document.getElementById('btn-export-csv').addEventListener('click', exportCsv);
    document.getElementById('btn-export-json').addEventListener('click', exportJson);

    const fileInput = document.getElementById('input-import-json');
    document.getElementById('btn-import-json').addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const normalized = normalizeState(JSON.parse(String(reader.result)));
          if (!normalized) throw new Error('格式不符');
          state = normalized;
          selectedYear = null;
          saveState();
          renderAll();
          showToast(`已匯入 ${state.records.length} 筆紀錄`);
        } catch (err) {
          showToast('匯入失敗：JSON 格式錯誤');
        }
      };
      reader.readAsText(file);
      e.target.value = '';
    });

    document.getElementById('btn-reset-seed').addEventListener('click', () => {
      if (!window.confirm('確定要還原為原始 Excel 種子資料？本機新增的修改將會被覆蓋。')) return;
      state = normalizeState(cloneSeed());
      selectedYear = null;
      saveState();
      renderAll();
      showToast('已還原為原始種子資料');
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        closeRecordModal();
        closeInfoModal();
      }
    });
  }

  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    });
  }

  initTheme();
  bindEvents();
  renderAll();
})();
