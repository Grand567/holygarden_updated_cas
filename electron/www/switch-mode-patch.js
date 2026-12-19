window.switchTeacherCasMode = function(mode) {
    window._currentTeacherCasMode = mode;
    const cdcTab = document.getElementById('tab-cas-cdc');
    const weeklyTab = document.getElementById('tab-cas-weekly');
    const cdcFilters = document.getElementById('cas-cdc-filters');

    if (mode === 'cdc') {
        if (cdcTab) {
            cdcTab.classList.add('active');
            cdcTab.style.borderBottom = '2px solid var(--primary)';
            cdcTab.style.color = 'var(--primary)';
            cdcTab.style.fontWeight = '700';
        }
        if (weeklyTab) {
            weeklyTab.classList.remove('active');
            weeklyTab.style.borderBottom = 'none';
            weeklyTab.style.color = 'var(--text-muted)';
            weeklyTab.style.fontWeight = '500';
        }
        if (cdcFilters) cdcFilters.style.display = 'flex';
    } else {
        if (weeklyTab) {
            weeklyTab.classList.add('active');
            weeklyTab.style.borderBottom = '2px solid var(--primary)';
            weeklyTab.style.color = 'var(--primary)';
            weeklyTab.style.fontWeight = '700';
        }
        if (cdcTab) {
            cdcTab.classList.remove('active');
            cdcTab.style.borderBottom = 'none';
            cdcTab.style.color = 'var(--text-muted)';
            cdcTab.style.fontWeight = '500';
        }
        if (cdcFilters) cdcFilters.style.display = 'none';
    }
    if (typeof window.loadTeacherCASData === 'function') {
        window.loadTeacherCASData();
    }
};


