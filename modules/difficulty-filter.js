/**
 * Detail difficulty badge filter module.
 */

(function () {
    const DIFFICULTIES = ['Get Real', 'Amateur', 'Novice'];

    function normalizeDifficultyName(value) {
        const normalized = window.DataNormalizer?.normalizeDifficulty
            ? window.DataNormalizer.normalizeDifficulty(value)
            : String(value ?? '').trim();
        return DIFFICULTIES.includes(normalized) ? normalized : '';
    }

    function getDifficultyBadgeClass(diffName) {
        if (diffName === 'Get Real') return 'difficulty-get-real';
        if (diffName === 'Amateur') return 'difficulty-amateur';
        return 'difficulty-novice';
    }

    function createDetailDifficultyFilter(options = {}) {
        const escapeHtml = typeof options.escapeHtml === 'function'
            ? options.escapeHtml
            : (value) => String(value ?? '');

        let activeDifficulties = new Set(DIFFICULTIES);
        let onChange = null;
        let isOpen = false;

        function setActiveDifficulties(nextSet) {
            activeDifficulties = new Set(nextSet);
        }

        function getActiveDifficulties() {
            return new Set(activeDifficulties);
        }

        function getActiveDifficultyLabel() {
            const orderedActive = DIFFICULTIES.filter(name => activeDifficulties.has(name));
            if (orderedActive.length === DIFFICULTIES.length) {
                return 'All difficulties';
            }
            return orderedActive.join(', ');
        }

        function initializeFromParam(difficultyParam) {
            activeDifficulties = new Set(DIFFICULTIES);
            if (!difficultyParam || difficultyParam === 'All difficulties') {
                return;
            }

            const requested = String(difficultyParam)
                .split(',')
                .map(part => normalizeDifficultyName(part))
                .filter(Boolean);

            if (requested.length > 0) {
                activeDifficulties = new Set(requested);
            }
        }

        function render(container) {
            if (!container) return;

            const isSingleActive = activeDifficulties.size === 1;
            const badgesHtml = DIFFICULTIES.map(name => {
                const isActive = activeDifficulties.has(name);
                const isDisabled = isSingleActive && isActive;
                const badgeClass = getDifficultyBadgeClass(name);

                return `<button type="button" class="difficulty-pill detail-difficulty-pill ${badgeClass}" data-difficulty="${escapeHtml(name)}" aria-pressed="${isActive ? 'true' : 'false'}" ${isDisabled ? 'disabled' : ''}>${escapeHtml(name)}</button>`;
            }).join('');

            container.innerHTML = `<button type="button" class="custom-select__toggle detail-difficulty-toggle" aria-expanded="${isOpen ? 'true' : 'false'}">Difficulty &#9662;</button>
                <div class="custom-select__menu detail-difficulty-menu" role="group" aria-label="Filter by difficulty" ${isOpen ? '' : 'hidden'}>
                    <div class="detail-difficulty-badges">${badgesHtml}</div>
                </div>`;
        }

        function setOpen(container, nextOpen) {
            isOpen = nextOpen;
            const toggle = container.querySelector('.detail-difficulty-toggle');
            const menu = container.querySelector('.detail-difficulty-menu');
            if (toggle && menu) {
                toggle.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
                menu.hidden = !isOpen;
            }
        }

        function toggleDifficulty(difficultyName, container) {
            const normalized = normalizeDifficultyName(difficultyName);
            if (!normalized) return;

            const isActive = activeDifficulties.has(normalized);
            if (isActive && activeDifficulties.size === 1) {
                return;
            }

            if (isActive) {
                activeDifficulties.delete(normalized);
            } else {
                activeDifficulties.add(normalized);
            }

            render(container);
            if (typeof onChange === 'function') {
                onChange(new Set(activeDifficulties));
            }
        }

        function bind(container, onDifficultyChange) {
            if (!container) return;
            onChange = typeof onDifficultyChange === 'function' ? onDifficultyChange : null;

            container.addEventListener('click', (event) => {
                const target = event.target;
                if (!(target instanceof HTMLElement)) return;
                if (target.closest('.detail-difficulty-toggle')) {
                    setOpen(container, !isOpen);
                    return;
                }
                const badge = target.closest('button[data-difficulty]');
                if (!badge || badge.hasAttribute('disabled')) return;
                toggleDifficulty(badge.getAttribute('data-difficulty') || '', container);
            });

            container.addEventListener('keydown', event => {
                if (event.key === 'Escape' && isOpen) setOpen(container, false);
            });

            document.addEventListener('click', event => {
                const eventPath = typeof event.composedPath === 'function' ? event.composedPath() : [];
                if (!container.contains(event.target) && !eventPath.includes(container) && isOpen) {
                    setOpen(container, false);
                }
            }, true);
        }

        function isDifficultyActive(value) {
            const normalized = normalizeDifficultyName(value);
            if (!normalized) return false;
            return activeDifficulties.has(normalized);
        }

        function isAllActive() {
            return activeDifficulties.size === DIFFICULTIES.length;
        }

        return {
            bind,
            getActiveDifficulties,
            getActiveDifficultyLabel,
            initializeFromParam,
            isAllActive,
            isDifficultyActive,
            render,
            setActiveDifficulties
        };
    }

    window.R3EDetailDifficultyFilter = {
        create: createDetailDifficultyFilter,
        normalizeDifficultyName
    };
})();