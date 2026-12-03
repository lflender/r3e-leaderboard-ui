(function () {
    const MAX_CLASS_IDS = 15;
    const EXCLUDED_CLASS_NAMES = new Set(['safety car', 'shopping cart']);

    function normalizeClassName(value) {
        return String(value || '').trim().toLowerCase();
    }

    function getEntryClassName(entry) {
        const rawClassName = entry?.ClassName || entry?.class_name || entry?.CarClassName ||
            entry?.['Car Class'] || entry?.CarClass || entry?.car_class || entry?.Class || entry?.class;
        if (typeof rawClassName !== 'object' || rawClassName === null) {
            return String(rawClassName || '').trim();
        }
        return String(
            rawClassName.class?.Name ||
            rawClassName.class?.name ||
            rawClassName['class-name'] ||
            rawClassName.Name ||
            rawClassName.name ||
            ''
        ).trim();
    }

    function matchesEntryClassNames(entry, classNames) {
        const entryClassName = normalizeClassName(getEntryClassName(entry));
        if (!entryClassName || !Array.isArray(classNames)) return false;
        return classNames.some(className => normalizeClassName(
            typeof className === 'object' && className !== null
                ? className.className || className.name || ''
                : className
        ) === entryClassName);
    }

    function getClassIdMap(carClassesData) {
        const result = new Map();
        Object.entries(carClassesData || {}).forEach(([classId, className]) => {
            result.set(normalizeClassName(className), String(classId));
        });
        return result;
    }

    function parseIncludedCars(value) {
        if (!value) return {};
        try {
            const parsed = JSON.parse(value);
            if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
                throw new Error('Expected an object mapping class IDs to car names');
            }
            const result = {};
            Object.entries(parsed).forEach(([classId, cars]) => {
                if (!Array.isArray(cars) || cars.some(car => typeof car !== 'string')) {
                    throw new Error(`Invalid car list for class ${classId}`);
                }
                result[String(classId)] = cars;
            });
            return result;
        } catch (error) {
            console.warn('Ignoring invalid included car selection in URL:', error);
            return {};
        }
    }

    function filterEntriesByIncludedCars(entries, includedCars, carClassesData) {
        const partialClassIds = new Set(Object.keys(includedCars || {}));
        if (!Array.isArray(entries) || partialClassIds.size === 0) return entries || [];

        const classIdByName = new Map(
            Object.entries(carClassesData || {}).map(([id, name]) => [normalizeClassName(name), String(id)])
        );
        return entries.filter(entry => {
            let classId = String(entry.ClassID || entry.class_id || entry.classId || entry['Class ID'] || '');
            const className = getEntryClassName(entry);
            const classIdFromName = classIdByName.get(normalizeClassName(className));
            if (!partialClassIds.has(classId) && partialClassIds.has(classIdFromName)) {
                classId = classIdFromName;
            }
            if (!partialClassIds.has(classId)) return true;

            const selectedCars = includedCars[classId];
            const carName = String(entry.Car || entry.car?.Name || entry.car?.name || '').trim();
            return selectedCars.includes(carName);
        });
    }

    function buildDetailUrl(href, selection) {
        const url = new URL(href);
        const classIds = Array.from(new Set((selection.classIds || []).map(String)));
        url.searchParams.set('classes', classIds.join(','));
        url.searchParams.delete('class');
        url.searchParams.delete('superclass');

        const includedCars = selection.includedCars || {};
        if (Object.keys(includedCars).length > 0) {
            url.searchParams.set('includedCars', JSON.stringify(includedCars));
        } else {
            url.searchParams.delete('includedCars');
        }
        return url.href;
    }

    function create(options = {}) {
        const container = options.container;
        if (!container) return null;

        const escapeHtml = typeof options.escapeHtml === 'function'
            ? options.escapeHtml
            : value => String(value ?? '');
        const classIdByName = getClassIdMap(options.carClassesData);
        const rowsById = new Map();
        (Array.isArray(options.carsData) ? options.carsData : []).forEach(entry => {
            const className = String(entry.class || entry.car_class || entry.CarClass || '').trim();
            const classId = classIdByName.get(normalizeClassName(className));
            if (!classId || EXCLUDED_CLASS_NAMES.has(normalizeClassName(className)) || rowsById.has(classId)) return;
            rowsById.set(classId, {
                classId,
                className,
                logo: entry.logo || '',
                cars: (Array.isArray(entry.cars) ? entry.cars : [])
                    .map(car => String(car.car || '').trim())
                    .filter(Boolean)
            });
        });

        const rows = Array.from(rowsById.values())
            .sort((a, b) => a.className.localeCompare(b.className));
        const selectedByClass = new Map();
        const initiallySelectedIds = new Set((options.initialClassIds || []).map(String));
        const initiallyIncludedCars = options.initialIncludedCars || {};

        rows.forEach(row => {
            const includedCars = initiallyIncludedCars[row.classId];
            if (Array.isArray(includedCars)) {
                const selectedCars = new Set(includedCars.filter(car => row.cars.includes(car)));
                if (selectedCars.size === row.cars.length && row.cars.length > 0) {
                    selectedByClass.set(row.classId, null);
                } else if (selectedCars.size > 0) {
                    selectedByClass.set(row.classId, selectedCars);
                }
            } else if (initiallySelectedIds.has(row.classId)) {
                selectedByClass.set(row.classId, null);
            }
        });

        const listHtml = rows.map(row => {
            const logoHtml = row.logo
                ? `<img class="detail-customize__class-logo" src="${escapeHtml(row.logo)}" alt="" loading="lazy" decoding="async">`
                : '';
            const carListHtml = row.cars.length > 1
                ? `<div class="detail-customize__cars">${row.cars.map(car => `
                    <label class="detail-customize__car-item">
                        <input type="checkbox" data-detail-car="${escapeHtml(car)}" aria-label="Include ${escapeHtml(car)}">
                        <span>${escapeHtml(car)}</span>
                    </label>`).join('')}
                </div>`
                : '';
            const singleClass = row.cars.length <= 1 ? ' detail-customize__class--single' : '';
            return `<div class="detail-customize__class${singleClass}" data-detail-class="${escapeHtml(row.classId)}">
                <div class="detail-customize__class-header">
                    <input type="checkbox" class="detail-customize__class-checkbox" aria-label="Include all ${escapeHtml(row.className)} cars">
                    <button type="button" class="detail-customize__expand" aria-label="Expand ${escapeHtml(row.className)} cars" aria-expanded="false">&#9654;</button>
                    ${logoHtml}
                    <span class="detail-customize__class-name">${escapeHtml(row.className)}</span>
                </div>
                ${carListHtml}
            </div>`;
        }).join('');

        container.innerHTML = `<button type="button" class="custom-select__toggle detail-customize__toggle" aria-expanded="false">Customize</button>
            <div class="detail-customize__menu" hidden>
                <div class="detail-customize__classes">${listHtml}</div>
                <p class="detail-customize__message" aria-live="polite"></p>
            </div>`;

        const toggle = container.querySelector('.detail-customize__toggle');
        const menu = container.querySelector('.detail-customize__menu');
        const message = container.querySelector('.detail-customize__message');

        function setOpen(isOpen) {
            menu.hidden = !isOpen;
            toggle.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
            toggle.textContent = isOpen ? 'Apply' : 'Customize';
        }

        function syncClassRow(classId) {
            const classRow = container.querySelector(`[data-detail-class="${classId}"]`);
            if (!classRow) return;
            const row = rowsById.get(classId);
            const selection = selectedByClass.get(classId);
            const classCheckbox = classRow.querySelector('.detail-customize__class-checkbox');
            const fullySelected = selection === null;
            const selectedCars = fullySelected ? new Set(row.cars) : (selection || new Set());

            classCheckbox.checked = fullySelected;
            classCheckbox.indeterminate = !fullySelected && selectedCars.size > 0;
            classRow.querySelectorAll('input[data-detail-car]').forEach(carCheckbox => {
                carCheckbox.checked = selectedCars.has(carCheckbox.dataset.detailCar);
            });
        }

        rows.forEach(row => syncClassRow(row.classId));

        function getSelection() {
            const classIds = [];
            const includedCars = {};
            selectedByClass.forEach((selectedCars, classId) => {
                classIds.push(classId);
                if (selectedCars instanceof Set) {
                    includedCars[classId] = Array.from(selectedCars);
                }
            });
            classIds.sort((a, b) => Number(a) - Number(b));
            return { classIds, includedCars };
        }

        function submitSelection() {
            const selection = getSelection();
            if (selection.classIds.length === 0) {
                message.textContent = 'Select at least one car class or car.';
                return;
            }
            if (selection.classIds.length > MAX_CLASS_IDS) {
                message.textContent = `Select no more than ${MAX_CLASS_IDS} classes.`;
                return;
            }
            if (typeof options.onApply !== 'function') {
                console.error('Detail customization cannot be applied: no apply handler is configured.');
                message.textContent = 'Unable to apply this selection.';
                return;
            }
            options.onApply(selection);
        }

        container.addEventListener('click', event => {
            const target = event.target;
            if (!(target instanceof HTMLElement)) return;

            if (target.closest('.detail-customize__toggle')) {
                if (menu.hidden) {
                    message.textContent = '';
                    setOpen(true);
                } else {
                    submitSelection();
                }
                return;
            }

            const expandButton = target.closest('.detail-customize__expand');
            if (expandButton) {
                const classRow = expandButton.closest('.detail-customize__class');
                if (!classRow || classRow.classList.contains('detail-customize__class--single')) return;
                const isOpen = classRow.classList.toggle('is-open');
                expandButton.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
            }
        });

        container.addEventListener('change', event => {
            const target = event.target;
            if (!(target instanceof HTMLInputElement)) return;

            const classRow = target.closest('.detail-customize__class');
            if (!classRow) return;
            const classId = classRow.dataset.detailClass;

            if (target.classList.contains('detail-customize__class-checkbox')) {
                if (target.checked) {
                    selectedByClass.set(classId, null);
                } else {
                    selectedByClass.delete(classId);
                }
            } else if (target.matches('input[data-detail-car]')) {
                const row = rowsById.get(classId);
                const current = selectedByClass.get(classId);
                const selectedCars = current === null ? new Set(row.cars) : new Set(current || []);
                if (target.checked) {
                    selectedCars.add(target.dataset.detailCar);
                } else {
                    selectedCars.delete(target.dataset.detailCar);
                }

                if (selectedCars.size === row.cars.length && row.cars.length > 0) {
                    selectedByClass.set(classId, null);
                } else if (selectedCars.size > 0) {
                    selectedByClass.set(classId, selectedCars);
                } else {
                    selectedByClass.delete(classId);
                }
            } else {
                return;
            }

            message.textContent = '';
            syncClassRow(classId);
        });

        container.addEventListener('keydown', event => {
            if (event.key === 'Escape' && !menu.hidden) setOpen(false);
        });

        document.addEventListener('click', event => {
            if (!container.contains(event.target) && !menu.hidden) setOpen(false);
        }, true);

        return { getSelection, setOpen };
    }

    window.R3EDetailCustomizer = {
        buildDetailUrl,
        create,
        filterEntriesByIncludedCars,
        matchesEntryClassNames,
        parseIncludedCars
    };
})();
