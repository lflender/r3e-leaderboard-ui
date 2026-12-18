import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadBrowserScript } from '../helpers/script-loader.js';

function buildDom() {
    return [
        '<input id="driver-search" />',
        '<select id="track-filter"></select>',
        '<div id="track-filter-ui"></div>',
        '<select id="class-filter"></select>',
        '<div id="track-class-filter-ui"></div>',
        '<div id="driver-wheel-filter-ui"></div>',
        '<div id="results-container"></div>'
    ].join('');
}

beforeAll(() => {
    loadBrowserScript('modules/time-helper.js');
    loadBrowserScript('modules/sort-service.js');
    document.body.innerHTML = buildDom();
    window.TRACKS_DATA = [{ id: 1, label: 'Spa' }];
    window.CARS_DATA = [
        { class: 'GT3 Class', superclass: 'GT3', cars: [{ car_class: 'GT3 Class', car: 'Car A', wheel_cat: 'round flat' }] },
        { class: 'Touring', superclass: 'Touring', cars: [{ car_class: 'Touring', car: 'Car B', wheel_cat: 'gt' }] },
        { class: 'Open Wheel', superclass: 'Open', cars: [{ car_class: 'Open Wheel', car: 'Car C', wheel_cat: 'round' }] }
    ];
    window.getCarClassName = id => ({ '1': 'GT3 Class', '2': 'Touring', '3': 'Open Wheel' }[String(id)] || String(id));
    window.R3ECarUtils = {
        wheelBadge: (cat) => `<span class="car-badge">${cat}</span>`
    };
    window.resolveMpPos = vi.fn().mockReturnValue(null);
    window.CustomSelect = class {
        constructor(id, options, onChange) {
            this.options = options;
            this.onChange = onChange;
            this.currentValue = '';
            window.customSelects = window.customSelects || {};
            window.customSelects[id] = this;
        }

        setValue(value, options = {}) {
            this.currentValue = value;
            if (options.notify !== false && this.onChange) {
                this.onChange(value, { source: options.source || 'programmatic' });
            }
        }
    };
    window.tableRenderer = {
        filterAndSortKeys: vi.fn(keys => keys),
        renderDriverGroupedTable: vi.fn(() => '<table><tbody><tr><td>ok</td></tr></tbody></table>')
    };
    window.TemplateHelper = {
        showLoading: vi.fn(async (container, message = 'Loading...') => {
            container.innerHTML = `<div>${message}</div>`;
        }),
        showNoResults: vi.fn(async (container) => {
            container.innerHTML = '<div>No results found</div>';
        })
    };
    window.R3EUtils = {
        ...window.R3ETimeUtils,
        escapeHtml: s => String(s),
        updateUrlParam: vi.fn(),
        getUrlParam: vi.fn().mockReturnValue('')
    };
    window.dataService = {
        searchDriver: vi.fn().mockResolvedValue([]),
        enrichLapTimeGaps: vi.fn().mockResolvedValue([])
    };
    window.FilterOptionsService = {
        getClassOptionsFromCarsData: vi.fn().mockReturnValue([]),
        getSuperclassOptions: vi.fn().mockReturnValue([]),
        getTrackOptions: vi.fn().mockReturnValue([{ value: '', label: 'All tracks' }]),
        matchesWheelFilter: vi.fn((entry, wheelFilter) => {
            const className = entry.car_class || entry.CarClass || entry['Car Class'] || entry.Class || entry.class ||
                window.getCarClassName(entry.class_id || entry.ClassID || entry.classId);
            const classEntry = window.CARS_DATA.find(item =>
                String(item.class || '').toLowerCase() === String(className).toLowerCase()
            );
            const car = classEntry?.cars?.[0];
            const wheel = String(car?.wheel_cat || '').toLowerCase().trim();
            return wheelFilter === 'round_and_roundflat'
                ? ['round', 'round flat', 'round (flat)'].includes(wheel)
                : wheel === wheelFilter;
        })
    };
    window.R3EAnalytics = { track: vi.fn() };

    window.generatePaginationHTML = vi.fn().mockReturnValue('');

    loadBrowserScript('modules/filter-state.js');
    loadBrowserScript('modules/pages/driver-search.js');
});

beforeEach(() => {
    document.body.innerHTML = buildDom();
    window.localStorage.clear();
    window.sessionStorage.clear();
    window.customSelects = {};
    window.FilterOptionsService.getTrackOptions.mockReturnValue([{ value: '', label: 'All tracks' }]);
    window.FilterOptionsService.getClassOptionsFromCarsData.mockReturnValue([]);
    window.FilterOptionsService.getSuperclassOptions.mockReturnValue([]);
    window.R3EUtils.updateUrlParam.mockClear();
    window.dataService.searchDriver.mockReset();
    window.dataService.searchDriver.mockResolvedValue([]);
    window.dataService.enrichLapTimeGaps.mockReset();
    window.dataService.enrichLapTimeGaps.mockResolvedValue([]);
    delete window.dataService.fetchPoleTime;
    delete window.R3EUtils.parseLapTimeToMillis;
    delete window.tableRenderer.renderLapTimeCell;
    delete window.tableRenderer.renderGapPercentCell;
    window.tableRenderer.filterAndSortKeys.mockClear();
    window.tableRenderer.renderDriverGroupedTable.mockClear();
    delete window.ColumnConfig;
});

describe('driver-search integration', () => {
    it('restores saved track, class, and wheel filters', () => {
        window.FilterOptionsService.getTrackOptions.mockReturnValue([
            { value: '', label: 'All tracks' },
            { value: '1', label: 'Spa' }
        ]);
        window.FilterOptionsService.getClassOptionsFromCarsData.mockReturnValue([
            { value: 'GT3 Class', label: 'GT3 Class' }
        ]);
        window.PageFilterState.write('drivers', 'track', '1');
        window.PageFilterState.write('drivers', 'class', 'GT3 Class');
        window.PageFilterState.write('drivers', 'wheel', 'round');

        const ds = new window.driverSearch.constructor();

        expect(ds.selectedTrack).toBe('1');
        expect(ds.selectedClass).toBe('GT3 Class');
        expect(ds.selectedWheel).toBe('round');
        expect(document.getElementById('track-filter').value).toBe('1');
        expect(window.customSelects['track-filter-ui'].currentValue).toBe('1');
        expect(window.customSelects['track-class-filter-ui'].currentValue).toBe('GT3 Class');
        expect(window.customSelects['driver-wheel-filter-ui'].currentValue).toBe('round');
    });

    it('auto-initializes and exposes pagination/sort handlers', () => {
        expect(window.driverSearch).toBeTruthy();
        const ds = new window.driverSearch.constructor();
        expect(typeof window.goToPage).toBe('function');
        expect(typeof window.sortDriverGroups).toBe('function');
        expect(ds.isDriverSearchPage).toBe(true);
    });

    it('clears results when input length is below minimum', () => {
        const ds = new window.driverSearch.constructor();
        const input = document.getElementById('driver-search');
        const results = document.getElementById('results-container');
        results.innerHTML = 'old content';

        input.value = 'ab';
        input.dispatchEvent(new Event('input'));

        expect(results.innerHTML).toBe('');
    });

    it('does not restore results from an in-flight search after the input is cleared', async () => {
        let resolveSearch;
        window.dataService.searchDriver.mockImplementationOnce(() => new Promise(resolve => {
            resolveSearch = resolve;
        }));
        const ds = new window.driverSearch.constructor();
        const search = ds.searchDriver('Alice');
        await vi.waitFor(() => expect(resolveSearch).toBeTypeOf('function'));

        const input = document.getElementById('driver-search');
        input.value = '';
        input.dispatchEvent(new Event('input', { bubbles: true }));
        resolveSearch([]);
        await search;

        expect(document.getElementById('results-container').innerHTML).toBe('');
    });

    it('enter key triggers immediate search and URL update', async () => {
        const ds = new window.driverSearch.constructor();
        const input = document.getElementById('driver-search');
        window.dataService.searchDriver.mockResolvedValueOnce([]);

        input.value = 'Alice';
        input.dispatchEvent(new KeyboardEvent('keypress', { key: 'Enter', bubbles: true }));

        await new Promise(resolve => setTimeout(resolve, 0));

        expect(window.R3EUtils.updateUrlParam).toHaveBeenCalledWith('driver', 'Alice');
        expect(window.dataService.searchDriver).toHaveBeenCalledWith('Alice', {
            trackId: '',
            className: ''
        });
        expect(ds.lastSearchTerm).toBe('Alice');
    });

    it('re-renders current results when a sort header changes', async () => {
        const ds = new window.driverSearch.constructor();
        ds.currentSearchId = 1;
        ds.allResults = [{
            driver: 'Alice',
            entries: [{ position: '1', lap_time: '1:30.000', track: 'Spa', car_class: 'GT3' }]
        }];

        await ds.sortDriverGroups('position');

        expect(window.tableRenderer.renderDriverGroupedTable).toHaveBeenCalledTimes(1);
        expect(window.tableRenderer.renderDriverGroupedTable).toHaveBeenLastCalledWith(
            ds.allResults,
            ['position', 'lap_time', 'track', 'car_class'],
            'position'
        );
    });

    it('restores the saved Laptime sort before rendering refreshed results', async () => {
        const results = [{
            driver: 'Alice',
            entries: [
                { position: 2, laptime: '1:31.000' },
                { position: 1, laptime: '1:29.500' }
            ]
        }];
        const beforeRefresh = new window.driverSearch.constructor();
        beforeRefresh.currentSearchId = 1;
        beforeRefresh.allResults = results;
        await beforeRefresh.sortDriverGroups('lapTimeToggle');

        expect(window.localStorage.getItem('driverInfoSortPreference')).toBe('lapTime');
        window.tableRenderer.renderDriverGroupedTable.mockClear();

        const afterRefresh = new window.driverSearch.constructor();
        afterRefresh.currentSearchId = 2;
        afterRefresh.allResults = results;
        await afterRefresh.displayResults(results);

        expect(afterRefresh.currentSortBy).toBe('lapTime');
        expect(window.tableRenderer.renderDriverGroupedTable).toHaveBeenCalledWith(
            results,
            ['position', 'laptime'],
            'lapTime'
        );
    });

    it('re-renders current results when pagination changes', async () => {
        const ds = new window.driverSearch.constructor();
        ds.currentSearchId = 2;
        ds.itemsPerPage = 1;
        ds.allResults = [
            { driver: 'Alice', entries: [{ position: '1', lap_time: '1:30.000', track: 'Spa', car_class: 'GT3' }] },
            { driver: 'Bob', entries: [{ position: '2', lap_time: '1:31.000', track: 'Monza', car_class: 'GT3' }] }
        ];
        document.getElementById('results-container').scrollIntoView = vi.fn();

        await ds.goToPage(2);

        expect(window.tableRenderer.renderDriverGroupedTable).toHaveBeenCalledTimes(1);
        expect(window.tableRenderer.renderDriverGroupedTable).toHaveBeenLastCalledWith(
            [ds.allResults[1]],
            ['position', 'lap_time', 'track', 'car_class'],
            'gap'
        );
    });

    it('adds a synthetic track column when results only contain track_id', async () => {
        window.ColumnConfig = {
            getOrderedColumns: vi.fn(keys => keys),
            isColumnType: vi.fn((key, type) => type === 'TRACK' && ['Track', 'track', 'TrackName', 'track_name'].includes(key))
        };

        const ds = new window.driverSearch.constructor();
        ds.currentSearchId = 3;
        ds.allResults = [{
            driver: 'Alice',
            entries: [{ position: '1', lap_time: '1:30.000', track_id: '10', car_class: 'GT3' }]
        }];

        await ds.displayResults(ds.allResults);

        expect(window.ColumnConfig.getOrderedColumns).toHaveBeenCalledWith(
            ['position', 'lap_time', 'track_id', 'car_class', 'track'],
            { addSynthetic: true }
        );
    });

    it('keeps the difficulty column in driver results alongside the new-format fields', async () => {
        window.ColumnConfig = {
            getOrderedColumns: vi.fn(keys => keys),
            isColumnType: vi.fn((key, type) => type === 'DIFFICULTY' && ['Difficulty', 'difficulty', 'driving_model', 'DrivingModel'].includes(key))
        };

        const ds = new window.driverSearch.constructor();
        ds.currentSearchId = 4;
        ds.allResults = [{
            driver: 'Alice',
            entries: [{
                position: 1,
                laptime: '1m 17.522s, +08.643s',
                car: 'Formula RaceRoom Junior',
                car_class: 'FRJ Cup',
                difficulty: 'Amateur',
                track_id: '7976'
            }]
        }];

        await ds.displayResults(ds.allResults);

        expect(window.tableRenderer.renderDriverGroupedTable).toHaveBeenCalledWith(
            ds.allResults,
            ['position', 'laptime', 'car', 'car_class', 'difficulty', 'track_id', 'track'],
            'gap'
        );
    });

    it('delegates lap-time enrichment to DataService and updates rendered cells', async () => {
        window.tableRenderer.renderLapTimeCell = vi.fn(value => `<td class="lap-time-cell">${value}</td>`);
        window.tableRenderer.renderGapPercentCell = vi.fn(entry => `<td class="gap-percent-cell">${entry.laptime}</td>`);
        window.dataService.enrichLapTimeGaps.mockImplementation(async entries => {
            const entry = entries[0];
            const originalLapTime = entry.laptime;
            entry.laptime = `${originalLapTime}, +1.250s`;
            return [{ entry, originalLapTime }];
        });

        const ds = new window.driverSearch.constructor();
        ds.currentSearchId = 4;
        const results = [{
            driver: 'Alice',
            entries: [{
                position: 2,
                laptime: '1:21.250',
                track_id: '10',
                class_id: '5'
            }, {
                position: 1,
                laptime: '1:20.000',
                track_id: '10',
                class_id: '5'
            }]
        }];
        ds.allResults = results;

        window.tableRenderer.renderDriverGroupedTable.mockReturnValue(`
            <table><tbody><tr class="driver-data-row" data-trackid="10" data-classid="5" data-time="1:21.250">
                <td class="lap-time-cell">1:21.250</td><td class="gap-percent-cell">-</td>
            </tr></tbody></table>`);
        await ds.displayResults(results);

        expect(window.dataService.enrichLapTimeGaps).toHaveBeenCalledWith(results[0].entries);
        await vi.waitFor(() => {
            expect(results[0].entries[0].laptime).toBe('1:21.250, +1.250s');
            expect(window.tableRenderer.renderLapTimeCell).toHaveBeenCalledWith('1:21.250, +1.250s');
            expect(window.tableRenderer.renderGapPercentCell).toHaveBeenCalledWith(results[0].entries[0]);
            expect(window.tableRenderer.renderDriverGroupedTable).toHaveBeenCalledTimes(1);
            expect(document.querySelector('.driver-data-row').getAttribute('data-time')).toBe('1:21.250, +1.250s');
        });
    });

    it('re-sorts by Lap % after asynchronously enriching new backend entries', async () => {
        window.tableRenderer.renderLapTimeCell = vi.fn(value => `<td class="lap-time-cell">${value}</td>`);
        window.tableRenderer.renderGapPercentCell = vi.fn(() => '<td class="gap-percent-cell">-</td>');
        window.dataService.enrichLapTimeGaps.mockImplementation(async entries => {
            const entry = entries[0];
            if (entry.laptime.includes(',')) return [];
            const originalLapTime = entry.laptime;
            entry.laptime = `${originalLapTime}, +1.250s`;
            return [{ entry, originalLapTime }];
        });

        const ds = new window.driverSearch.constructor();
        ds.currentSearchId = 8;
        ds.currentSortBy = 'gapPercent';
        const results = [{
            driver: 'Alice',
            entries: [{
                position: 2,
                laptime: '1:21.250',
                track_id: '10',
                class_id: '5'
            }]
        }];
        ds.allResults = results;
        window.tableRenderer.renderDriverGroupedTable.mockReturnValue(`
            <table><tbody><tr class="driver-data-row" data-trackid="10" data-classid="5" data-time="1:21.250">
                <td class="lap-time-cell">1:21.250</td><td class="gap-percent-cell">-</td>
            </tr></tbody></table>`);

        await ds.displayResults(results);

        await vi.waitFor(() => {
            expect(results[0].entries[0].laptime).toBe('1:21.250, +1.250s');
            expect(window.tableRenderer.renderDriverGroupedTable).toHaveBeenCalledTimes(2);
        });
    });

    it('filters results by pathId from URL id param', async () => {
        window.R3EUtils.getUrlParam.mockImplementation((param) => {
            if (param === 'driver') return '"Alex Fernandez"';
            if (param === 'id') return '99999';
            return '';
        });
        window.dataService.searchDriver.mockResolvedValueOnce([
            { driver: 'Alex Fernandez', pathId: '11111', entries: [{ position: '1' }] },
            { driver: 'Alex Fernandez', pathId: '99999', entries: [{ position: '5' }] }
        ]);

        const ds = new window.driverSearch.constructor();
        // Wait for URL-triggered search
        await new Promise(r => setTimeout(r, 100));

        expect(ds.allResults).toHaveLength(1);
        expect(ds.allResults[0].pathId).toBe('99999');
    });

    it('shows all results when URL id param does not match any pathId', async () => {
        window.R3EUtils.getUrlParam.mockImplementation((param) => {
            if (param === 'driver') return '"Alex Fernandez"';
            if (param === 'id') return 'nonexistent';
            return '';
        });
        window.dataService.searchDriver.mockResolvedValueOnce([
            { driver: 'Alex Fernandez', pathId: '11111', entries: [{ position: '1' }] },
            { driver: 'Alex Fernandez', pathId: '99999', entries: [{ position: '5' }] }
        ]);

        const ds = new window.driverSearch.constructor();
        await new Promise(r => setTimeout(r, 100));

        expect(ds.allResults).toHaveLength(2);
    });

    it('debounced input triggers search after delay for terms >= 3 chars', async () => {
        vi.useFakeTimers();
        const ds = new window.driverSearch.constructor();
        const input = document.getElementById('driver-search');

        window.dataService.searchDriver.mockResolvedValueOnce([
            { driver: 'Alice Smith', entries: [{ position: '1', lap_time: '1:30.000', track: 'Spa', car_class: 'GT3' }] }
        ]);

        input.value = 'Ali';
        input.dispatchEvent(new Event('input'));

        // Should not have searched immediately
        expect(window.dataService.searchDriver).not.toHaveBeenCalled();

        // Advance timers past debounce (300ms)
        await vi.advanceTimersByTimeAsync(400);

        expect(window.dataService.searchDriver).toHaveBeenCalledWith('Ali', expect.any(Object));
        vi.useRealTimers();
    });

    it('tracks analytics when search is performed', async () => {
        const ds = new window.driverSearch.constructor();
        const input = document.getElementById('driver-search');
        window.R3EAnalytics.track.mockClear();

        window.dataService.searchDriver.mockResolvedValueOnce([
            { driver: 'Bob', entries: [{ position: '1', lap_time: '1:25.000', track: 'Monza', car_class: 'GT3' }] }
        ]);

        input.value = 'Bob';
        input.dispatchEvent(new KeyboardEvent('keypress', { key: 'Enter', bubbles: true }));
        await new Promise(r => setTimeout(r, 50));

        expect(window.R3EAnalytics.track).toHaveBeenCalledWith(
            'driver search performed',
            expect.objectContaining({ search_term: 'Bob' })
        );
    });

    it('discards stale results when a newer search supersedes', async () => {
        const ds = new window.driverSearch.constructor();
        const input = document.getElementById('driver-search');

        // First search — delay resolution
        let resolveFirst;
        window.dataService.searchDriver.mockImplementationOnce(() =>
            new Promise(r => { resolveFirst = r; })
        );
        // Second search — resolves immediately
        window.dataService.searchDriver.mockResolvedValueOnce([
            { driver: 'Carol', entries: [{ position: '1', lap_time: '1:22.000', track: 'Spa', car_class: 'GT3' }] }
        ]);

        input.value = 'Alice';
        input.dispatchEvent(new KeyboardEvent('keypress', { key: 'Enter', bubbles: true }));

        // Immediately start a second search
        input.value = 'Carol';
        input.dispatchEvent(new KeyboardEvent('keypress', { key: 'Enter', bubbles: true }));
        await new Promise(r => setTimeout(r, 50));

        // Now resolve the first (stale) search
        resolveFirst([{ driver: 'Alice', entries: [{ position: '2', lap_time: '1:30.000', track: 'Monza', car_class: 'GT4' }] }]);
        await new Promise(r => setTimeout(r, 50));

        // Stale results from first search should have been discarded
        // Only the second search (Carol) or empty should remain - not Alice
        const html = document.getElementById('results-container').innerHTML;
        expect(html).not.toContain('Alice');
    });

    it('sort toggle between gap and lapTime', async () => {
        const ds = new window.driverSearch.constructor();
        ds.currentSearchId = 5;
        ds.allResults = [{
            driver: 'Dave',
            entries: [{ position: '1', lap_time: '1:30.000', gap: '+0.500', track: 'Spa', car_class: 'GT3' }]
        }];

        // Default sort is gap
        expect(ds.currentSortBy).toBe('gap');

        // First click switches from gap to lap time.
        await ds.sortDriverGroups('lapTimeToggle');
        expect(ds.currentSortBy).toBe('lapTime');

        // Second click switches from lap time back to gap.
        await ds.sortDriverGroups('lapTimeToggle');
        expect(ds.currentSortBy).toBe('gap');

        // Other active sorts return to gap before toggling to lap time.
        ds.currentSortBy = 'gapPercent';
        await ds.sortDriverGroups('lapTimeToggle');
        expect(ds.currentSortBy).toBe('gap');
        await ds.sortDriverGroups('lapTimeToggle');
        expect(ds.currentSortBy).toBe('lapTime');
    });

    it('tracks analytics on sort change', async () => {
        const ds = new window.driverSearch.constructor();
        ds.currentSearchId = 6;
        ds.allResults = [{
            driver: 'Eve',
            entries: [{ position: '1', lap_time: '1:28.000', track: 'Spa', car_class: 'GT3' }]
        }];
        window.R3EAnalytics.track.mockClear();

        await ds.sortDriverGroups('position');

        expect(window.R3EAnalytics.track).toHaveBeenCalledWith(
            'driver sort changed',
            expect.objectContaining({ sort_by: 'position' })
        );
    });

    it('tracks analytics on pagination change', async () => {
        const ds = new window.driverSearch.constructor();
        ds.currentSearchId = 7;
        ds.itemsPerPage = 1;
        ds.allResults = [
            { driver: 'A', entries: [{ position: '1', lap_time: '1:30.000', track: 'Spa', car_class: 'GT3' }] },
            { driver: 'B', entries: [{ position: '2', lap_time: '1:31.000', track: 'Spa', car_class: 'GT3' }] }
        ];
        document.getElementById('results-container').scrollIntoView = vi.fn();
        window.R3EAnalytics.track.mockClear();

        await ds.goToPage(2);

        expect(window.R3EAnalytics.track).toHaveBeenCalledWith(
            'driver pagination changed',
            expect.objectContaining({ page_number: 2 })
        );
    });

    it('wheel filter removes entries that do not match the selected wheel type', async () => {
        window.R3EUtils.getUrlParam.mockReturnValue('');
        const ds = new window.driverSearch.constructor();
        ds.selectedWheel = 'gt';

        window.dataService.searchDriver.mockResolvedValueOnce([
            {
                driver: 'Alice',
                entries: [
                    { position: '1', lap_time: '1:30.000', car_class: 'GT3 Class' },
                    { position: '2', lap_time: '1:31.000', car_class: 'Touring' }
                ]
            }
        ]);

        const input = document.getElementById('driver-search');
        input.value = 'Alice';
        input.dispatchEvent(new KeyboardEvent('keypress', { key: 'Enter', bubbles: true }));
        await new Promise(r => setTimeout(r, 50));

        // Only the Touring entry (wheel_cat: 'gt') should remain
        expect(ds.allResults).toHaveLength(1);
        expect(ds.allResults[0].entries).toHaveLength(1);
        expect(ds.allResults[0].entries[0].car_class).toBe('Touring');
    });

    it('wheel filter removes entire driver group when no entries match', async () => {
        window.R3EUtils.getUrlParam.mockReturnValue('');
        const ds = new window.driverSearch.constructor();
        ds.selectedWheel = 'round';

        window.dataService.searchDriver.mockResolvedValueOnce([
            { driver: 'Bob', entries: [{ position: '1', lap_time: '1:28.000', car_class: 'Touring' }] }
        ]);

        const input = document.getElementById('driver-search');
        input.value = 'Bob';
        input.dispatchEvent(new KeyboardEvent('keypress', { key: 'Enter', bubbles: true }));
        await new Promise(r => setTimeout(r, 50));

        // Touring is 'gt', doesn't match 'round' — group is removed
        expect(ds.allResults).toHaveLength(0);
    });

    it('wheel filter round_and_roundflat matches both round and round flat', async () => {
        window.R3EUtils.getUrlParam.mockReturnValue('');
        const ds = new window.driverSearch.constructor();
        ds.selectedWheel = 'round_and_roundflat';

        window.dataService.searchDriver.mockResolvedValueOnce([
            {
                driver: 'Carol',
                entries: [
                    { position: '1', lap_time: '1:30.000', car_class: 'GT3 Class' },
                    { position: '2', lap_time: '1:31.000', car_class: 'Open Wheel' },
                    { position: '3', lap_time: '1:32.000', car_class: 'Touring' }
                ]
            }
        ]);

        const input = document.getElementById('driver-search');
        input.value = 'Carol';
        input.dispatchEvent(new KeyboardEvent('keypress', { key: 'Enter', bubbles: true }));
        await new Promise(r => setTimeout(r, 50));

        // GT3 Class = round flat, Open Wheel = round — both match; Touring = gt — excluded
        expect(ds.allResults[0].entries).toHaveLength(2);
        expect(ds.allResults[0].entries.map(e => e.car_class)).toEqual(['GT3 Class', 'Open Wheel']);
    });

    it('wheel filter matches backend entries that provide only class IDs', () => {
        const ds = new window.driverSearch.constructor();
        const results = [{
            driver: 'Alice',
            entries: [
                { class_id: '1', car_class: '', laptime: '1:30.000' },
                { class_id: '2', car_class: '', laptime: '1:31.000' }
            ]
        }];

        expect(ds._applyWheelFilter(results, 'round flat')).toEqual([{
            driver: 'Alice',
            entries: [results[0].entries[0]]
        }]);
    });

    it('no wheel filter returns all entries unfiltered', async () => {
        window.R3EUtils.getUrlParam.mockReturnValue('');
        const ds = new window.driverSearch.constructor();
        ds.selectedWheel = '';

        window.dataService.searchDriver.mockResolvedValueOnce([
            {
                driver: 'Dave',
                entries: [
                    { position: '1', lap_time: '1:30.000', car_class: 'GT3 Class' },
                    { position: '2', lap_time: '1:31.000', car_class: 'Touring' }
                ]
            }
        ]);

        const input = document.getElementById('driver-search');
        input.value = 'Dave';
        input.dispatchEvent(new KeyboardEvent('keypress', { key: 'Enter', bubbles: true }));
        await new Promise(r => setTimeout(r, 50));

        expect(ds.allResults[0].entries).toHaveLength(2);
    });
});
