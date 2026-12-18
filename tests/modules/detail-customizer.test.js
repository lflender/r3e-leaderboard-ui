import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadBrowserScript } from '../helpers/script-loader.js';

beforeAll(() => {
    loadBrowserScript('modules/detail-customizer.js');
});

beforeEach(() => {
    document.body.innerHTML = '<div id="customizer"></div>';
});

const carsData = [
    {
        class: 'GT3',
        cars: [{ car: 'Audi R8' }, { car: 'BMW M4' }]
    },
    {
        class: 'DTM',
        cars: [{ car: 'BMW M3' }]
    }
];
const carClassesData = { 5: 'GT3', 6: 'DTM' };

function createCustomizer(options = {}) {
    return window.R3EDetailCustomizer.create({
        container: document.getElementById('customizer'),
        carsData,
        carClassesData,
        escapeHtml: value => String(value ?? ''),
        ...options
    });
}

describe('detail customizer selection', () => {
    it('preselects current classes and supports a partial car selection', () => {
        const customizer = createCustomizer({ initialClassIds: ['5'] });
        const classCheckbox = document.querySelector('[data-detail-class="5"] .detail-customize__class-checkbox');
        const carCheckbox = document.querySelector('[data-detail-class="5"] input[data-detail-car="Audi R8"]');

        expect(classCheckbox.checked).toBe(true);
        expect(carCheckbox.checked).toBe(true);

        carCheckbox.checked = false;
        carCheckbox.dispatchEvent(new Event('change', { bubbles: true }));

        expect(classCheckbox.checked).toBe(false);
        expect(classCheckbox.indeterminate).toBe(true);
        expect(customizer.getSelection()).toEqual({
            classIds: ['5'],
            includedCars: { 5: ['BMW M4'] }
        });

    });

    it('selects a whole additional class from its class checkbox', () => {
        const customizer = createCustomizer({ initialClassIds: ['5'] });
        const classCheckbox = document.querySelector('[data-detail-class="6"] .detail-customize__class-checkbox');

        classCheckbox.checked = true;
        classCheckbox.dispatchEvent(new Event('change', { bubbles: true }));

        expect(customizer.getSelection()).toEqual({
            classIds: ['5', '6'],
            includedCars: {}
        });
    });

    it('builds a reload URL while preserving unrelated parameters', () => {
        const url = window.R3EDetailCustomizer.buildDetailUrl(
            'https://example.test/detail.html?track=10&class=5&difficulty=Amateur&superclass=GT3',
            { classIds: ['5', '6'], includedCars: { 6: ['BMW M3'] } }
        );
        const parsed = new URL(url);

        expect(parsed.searchParams.get('track')).toBe('10');
        expect(parsed.searchParams.get('difficulty')).toBe('Amateur');
        expect(parsed.searchParams.get('classes')).toBe('5,6');
        expect(parsed.searchParams.get('class')).toBeNull();
        expect(parsed.searchParams.get('superclass')).toBeNull();
        expect(JSON.parse(parsed.searchParams.get('includedCars'))).toEqual({ 6: ['BMW M3'] });
    });

    it('filters partial class selections using normalized class names', () => {
        const entries = [
            { ClassName: 'GT3', Car: 'Audi R8' },
            { ClassName: 'GT3', Car: 'BMW M4' },
            { ClassName: 'DTM', Car: 'BMW M3' }
        ];

        expect(window.R3EDetailCustomizer.filterEntriesByIncludedCars(
            entries,
            { 5: ['BMW M4'] },
            carClassesData
        )).toEqual([
            { ClassName: 'GT3', Car: 'BMW M4' },
            { ClassName: 'DTM', Car: 'BMW M3' }
        ]);
    });

    it('matches grouped car-filter classes when normalized class data is an object', () => {
        const entry = {
            CarClass: { 'class-name': 'ADAC GT Masters 2013' },
            ClassName: 'ADAC GT Masters 2013'
        };

        expect(window.R3EDetailCustomizer.matchesEntryClassNames(
            entry,
            ['ADAC GT Masters 2013', 'ADAC GT Masters 2014']
        )).toBe(true);
        expect(window.R3EDetailCustomizer.matchesEntryClassNames(
            entry,
            ['DTM 2020']
        )).toBe(false);
    });

    it('does not apply an empty selection', () => {
        const onApply = vi.fn();
        createCustomizer({ onApply });
        const button = document.querySelector('.detail-customize__toggle');
        button.click();
        button.click();

        expect(onApply).not.toHaveBeenCalled();
        expect(document.querySelector('.detail-customize__message').textContent)
            .toBe('Select at least one car class or car.');
    });

    it('reports the valid selection on apply', () => {
        const onApply = vi.fn();
        createCustomizer({ initialClassIds: ['5'], onApply });
        const toggle = document.querySelector('.detail-customize__toggle');
        toggle.click();
        expect(onApply).not.toHaveBeenCalled();

        document.querySelector('[data-detail-class="5"] input[data-detail-car="Audi R8"]').click();
        toggle.click();
        expect(onApply).toHaveBeenCalledWith({ classIds: ['5'], includedCars: { 5: ['BMW M4'] } });
    });
});

describe('detail filter dropdown coordination', () => {
    beforeAll(() => {
        window.R3EUtils = { escapeHtml: value => String(value ?? '') };
        window.matchMedia = vi.fn().mockReturnValue({ matches: false });
        loadBrowserScript('modules/clear-control.js');
        loadBrowserScript('modules/custom-select.js');
        loadBrowserScript('modules/difficulty-filter.js');
    });

    it('closes the other dropdowns in either direction without applying pending changes', () => {
        document.body.innerHTML = `
            <div id="car-filter" class="custom-select">
                <button class="custom-select__toggle"></button>
                <div class="custom-select__menu" hidden></div>
            </div>
            <div id="customizer"></div>
            <div id="difficulty"></div>`;
        const onApply = vi.fn();
        const customizer = createCustomizer({ initialClassIds: ['5'], onApply });
        const carFilter = new window.CustomSelect('car-filter', [{ value: '', label: 'All cars' }]);
        const difficultyContainer = document.getElementById('difficulty');
        const difficulty = window.R3EDetailDifficultyFilter.create();
        difficulty.render(difficultyContainer);
        difficulty.bind(difficultyContainer);

        const buttons = {
            car: () => carFilter.toggle,
            customizer: () => document.querySelector('.detail-customize__toggle'),
            difficulty: () => difficultyContainer.querySelector('.detail-difficulty-toggle')
        };
        const menus = {
            car: () => carFilter.menu,
            customizer: () => document.querySelector('.detail-customize__menu'),
            difficulty: () => difficultyContainer.querySelector('.detail-difficulty-menu')
        };

        const classCheckbox = document.querySelector('[data-detail-class="6"] .detail-customize__class-checkbox');
        for (const first of Object.keys(buttons)) {
            for (const second of Object.keys(buttons)) {
                if (first === second) continue;
                buttons[first]().click();
                expect(menus[first]().hidden).toBe(false);
                buttons[second]().click();
                expect(menus[first]().hidden).toBe(true);
                expect(buttons[first]().getAttribute('aria-expanded')).toBe('false');
                expect(menus[second]().hidden).toBe(false);
                document.body.click();
            }
        }

        buttons.customizer().click();
        classCheckbox.click();
        buttons.car().click();
        expect(onApply).not.toHaveBeenCalled();
        expect(customizer.getSelection().classIds).toEqual(['5', '6']);
        expect(buttons.customizer().textContent).toBe('Customize');
    });
});
