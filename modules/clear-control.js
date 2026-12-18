(function () {
    'use strict';

    function createButton(root, label, onClear) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'custom-select__clear';
        button.setAttribute('aria-label', label);
        button.textContent = '×';
        button.hidden = true;
        button.addEventListener('click', event => {
            event.preventDefault();
            event.stopPropagation();
            onClear();
        });
        root.appendChild(button);
        return button;
    }

    function attachSearch(root) {
        const input = root.querySelector('input');
        const label = input.getAttribute('aria-label') || input.placeholder || 'search';
        const button = createButton(root, `Clear ${label}`, () => {
            input.value = '';
            input.dispatchEvent(new Event('input', { bubbles: true }));
            input.focus();
        });
        button.hidden = false;
        return button;
    }

    window.ClearControl = { createButton, attachSearch };
    document.querySelectorAll('[data-clearable-search]').forEach(attachSearch);
})();
