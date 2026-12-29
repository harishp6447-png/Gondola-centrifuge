/* Seven Unlockable Achievements for SHEAVE — Gondola Centrifuge */
(function () {
  const STORAGE_KEY = 'sheave_achievements_v1';

  const LIST = [
    { id: 'ore_sorter', icon: '💎', title: 'Mineral Sorter', desc: 'Successfully separate 5+ ores in a run.' },
    { id: 'ore_master', icon: '✨', title: 'Master Alchemist', desc: 'Successfully separate 20+ ores in a run.' },
    { id: 'rotations_10', icon: '⚙️', title: 'Precision Rotor', desc: 'Complete 10 full centrifuge rotations.' },
    { id: 'high_g_ace', icon: '🎯', title: 'Centrifuge Ace', desc: 'Reach 4.0G+ with accurate rotation control.' },
    { id: 'conveyor_mgr', icon: '🔁', title: 'Conveyor Conductor', desc: 'Manage a belt direction reversal.' },
    { id: 'gale_survivor', icon: '🌬️', title: 'Gale Survivor', desc: 'Survive and clear a crosswind sector (L2+).' },
    { id: 'all_levels', icon: '🏆', title: 'Alpine Sovereign', desc: 'Complete all 5 mountain tramway levels.' }
  ];

  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch (_) {
      return {};
    }
  }

  function save(data) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch (_) {}
  }

  const unlocked = load();

  function showToast(ach) {
    const el = document.createElement('div');
    el.style.cssText = [
      'position:fixed', 'bottom:24px', 'right:24px', 'z-index:9999',
      'display:flex', 'align-items:center', 'gap:10px',
      'padding:12px 16px', 'border-radius:12px',
      'background:rgba(16,24,32,0.94)', 'color:#f4f7fa',
      'border:1px solid rgba(255,208,92,0.65)',
      'box-shadow:0 12px 32px rgba(0,0,0,0.45)',
      'font-family:system-ui,sans-serif',
      'transform:translateY(20px)', 'opacity:0',
      'transition:transform 0.25s ease, opacity 0.25s ease'
    ].join(';');
    el.innerHTML = `<span style="font-size:22px">${ach.icon}</span><div><div style="font-size:11px;font-weight:700;color:#ffd05c;letter-spacing:0.08em">ACHIEVEMENT UNLOCKED</div><div style="font-size:14px;font-weight:700">${ach.title}</div><div style="font-size:11px;color:#b8c7d4">${ach.desc}</div></div>`;
    document.body.appendChild(el);
    requestAnimationFrame(() => {
      el.style.transform = 'translateY(0)';
      el.style.opacity = '1';
    });
    setTimeout(() => {
      el.style.transform = 'translateY(16px)';
      el.style.opacity = '0';
      setTimeout(() => el.remove(), 300);
    }, 3600);
  }

  function unlock(id) {
    if (unlocked[id]) return false;
    const ach = LIST.find((a) => a.id === id);
    if (!ach) return false;
    unlocked[id] = Date.now();
    save(unlocked);
    showToast(ach);
    return true;
  }

  function checkOnComplete(st, lv, allDone) {
    if (!st || !lv) return;
    const rots = Math.abs(st.totalAngle || st.angle || 0) / (Math.PI * 2);
    if ((st.sortedCorrect || 0) >= 5) unlock('ore_sorter');
    if ((st.sortedCorrect || 0) >= 20) unlock('ore_master');
    if (rots >= 10) unlock('rotations_10');
    if ((st.peakG || 0) >= 4.0) unlock('high_g_ace');
    if ((st.activationCount || 0) >= 3 || (st.beltDirs && st.beltDirs.upperIn < 0)) unlock('conveyor_mgr');
    if (lv.id >= 2 && lv.wind) unlock('gale_survivor');
    if (allDone) unlock('all_levels');
  }

  window.Achievements = {
    list: LIST,
    unlocked,
    unlock,
    checkOnComplete,
    count: () => Object.keys(unlocked).length
  };
})();
