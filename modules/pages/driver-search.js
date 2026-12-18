/**
 * Driver Search Module
 * Handles driver search functionality, filtering, pagination, and results display
 */

class DriverSearch {
    constructor() {
        this.elements = {
            driverSearch: document.getElementById('driver-search'),
            trackFilter: document.getElementById('track-filter'),
            trackFilterUI: document.getElementById('track-filter-ui'),
            classFilter: document.getElementById('class-filter'),
            classFilterUI: document.getElementById('track-class-filter-ui') || document.getElementById('class-filter-ui'),
            resultsContainer: document.getElementById('results-container')
        };
        // Check if we're on the driver search page
        this.isDriverSearchPage = this.elements.driverSearch !== null;
        
        if (!this.isDriverSearchPage) return;

        // Pagination state
        this.currentPage = 1;
        this.itemsPerPage = 100;
        this.allResults = [];
        
        // Sort state - load from localStorage or default to 'gap'
        this.currentSortBy = this.loadSortPreference() || 'gap'; // 'gap', 'lapTime', or 'gapPercent'
        
        // Track last search time to prevent premature "no results" display
        this.lastSearchTime = 0;
        this.lastSearchTerm = ''; // Store last search term for filter changes
        
        // Filter values
        this.selectedTrack = ''; // Store selected track filter
        this.selectedClass = ''; // Store selected class/superclass filter
        this.selectedWheel = ''; // Store selected wheel filter
        this.savedFilters = PageFilterState.read('drivers');
        
        // Debounce timer for live search
        this.searchDebounceTimer = null;
        this.minSearchLength = 3;
        
        // Track search requests to prevent race conditions
        this.currentSearchId = 0;

        // Analytics: tracks how the search was triggered
        this._searchSource = 'input';
        this.hasTrackedPageShown = false;

        this.init();
    }

    /**
     * Initialize driver search functionality
     */
    init() {
        this.populateTrackFilter();
        this.populateClassFilter();
        this.setupCustomSelects();
        this.setupEventListeners();
        this.handleUrlDriverParam();
        this.trackPageShown();
        
        // Preload the driver mirror index so it's ready when the user types
        this.preloadDriverIndex();
        
        // Make goToPage available globally for pagination buttons
        window.goToPage = (page) => this.goToPage(page);
        
        // Make sortDriverGroups available globally for sorting
        window.sortDriverGroups = (sortBy) => this.sortDriverGroups(sortBy);
    }

    /**
     * Start loading the driver mirror index in the background.
     * This avoids the cold-start delay when the user types their first search.
     */
    preloadDriverIndex() {
        try {
            const dataService = window.R3EData;
            if (dataService && typeof dataService.loadDriverIndex === 'function') {
                dataService.loadDriverIndex().catch(() => {});
            }
        } catch (_) {
            // Non-critical: index will load on first search instead
        }
    }

    trackPageShown() {
        if (this.hasTrackedPageShown) return;
        if (typeof R3EAnalytics === 'undefined' || typeof R3EAnalytics.track !== 'function') return;

        const initialSearch = (this.elements.driverSearch && this.elements.driverSearch.value || '').trim();
        R3EAnalytics.track('driver page shown', {
            has_initial_search: initialSearch.length >= this.minSearchLength,
            initial_search_term: initialSearch || '',
            track_filter: this.selectedTrack || '',
            class_filter: this.selectedClass || ''
        });
        this.hasTrackedPageShown = true;
    }

    /**
     * Load sort preference from localStorage
     * @returns {string|null} Sort preference or null if not found
     */
    loadSortPreference() {
        try {
            const saved = localStorage.getItem('driverInfoSortPreference');
            // Validate that it's a known sort key
            if (saved && ['gap', 'lapTime', 'gapPercent', 'position', 'date_time', 'car_class', 'track'].includes(saved)) {
                return saved;
            }
        } catch (e) {
            // localStorage might be disabled or unavailable
            console.warn('localStorage not available:', e);
        }
        return null;
    }

    /**
     * Save sort preference to localStorage
     * @param {string} sortBy - Sort key to save
     */
    saveSortPreference(sortBy) {
        try {
            localStorage.setItem('driverInfoSortPreference', sortBy);
        } catch (e) {
            // localStorage might be full or disabled
            console.warn('Could not save sort preference:', e);
        }
    }

    /**
     * Sort search results by driver name (alphabetically), then by MP position
     * This handles multiple drivers with the same name from different countries/teams
     * @param {Array} results - Search results to sort in-place
     */
    sortResultsByMpPosition(results) {
        if (!Array.isArray(results) || results.length <= 1) return;
        
        results.sort((a, b) => {
            // Primary sort: driver name (case-insensitive, alphabetically)
            const nameA = String(a.driver || '').toLowerCase();
            const nameB = String(b.driver || '').toLowerCase();
            const nameCompare = nameA.localeCompare(nameB);
            if (nameCompare !== 0) return nameCompare;
            
            // Secondary sort: country (alphabetically)
            const countryA = String(a.country || '-').toLowerCase();
            const countryB = String(b.country || '-').toLowerCase();
            const countryCompare = countryA.localeCompare(countryB);
            if (countryCompare !== 0) return countryCompare;
            
            // Tertiary sort: team (alphabetically)
            const teamA = String(a.team || '-').toLowerCase();
            const teamB = String(b.team || '-').toLowerCase();
            const teamCompare = teamA.localeCompare(teamB);
            if (teamCompare !== 0) return teamCompare;
            
            // Final tiebreaker: MP position (ascending - lower position is better)
            const mpPosA = typeof resolveMpPos === 'function' ? resolveMpPos(a.driver, a.country) : null;
            const mpPosB = typeof resolveMpPos === 'function' ? resolveMpPos(b.driver, b.country) : null;
            
            // null values (not in leaderboard) go to the end
            if (mpPosA === null && mpPosB === null) return 0;
            if (mpPosA === null) return 1;
            if (mpPosB === null) return -1;
            return mpPosA - mpPosB;
        });
    }

    /**
     * Populate class filter from CARS_DATA
     */
    populateClassFilter() {
        if (!this.elements.classFilter) return;
        
        const classOptions = FilterOptionsService.getClassOptionsFromCarsData();
        if (classOptions.length === 0) return;
        
        const allOption = '<option value="">All classes</option>';
        const optionsHtml = classOptions.map(o => 
            `<option value="${R3EUtils.escapeHtml(o.value)}">${R3EUtils.escapeHtml(o.label)}</option>`
        ).join('');
        
        this.elements.classFilter.innerHTML = allOption + optionsHtml;
        const savedClass = String(this.savedFilters.class || '');
        if (classOptions.some(option => String(option.value) === savedClass)) {
            this.selectedClass = savedClass;
            this.elements.classFilter.value = savedClass;
        }
    }

    /**
     * Populate track filter from TRACKS_DATA
     */
    populateTrackFilter() {
        if (!this.elements.trackFilter) return;

        const trackOptions = FilterOptionsService.getTrackOptions();
        if (trackOptions.length === 0) return;

        const allOption = '<option value="">All tracks</option>';
        const optionsHtml = trackOptions.slice(1).map(option =>
            `<option value="${R3EUtils.escapeHtml(String(option.value))}">${R3EUtils.escapeHtml(option.label)}</option>`
        ).join('');

        this.elements.trackFilter.innerHTML = allOption + optionsHtml;
        const savedTrack = String(this.savedFilters.track || '');
        if (trackOptions.some(option => String(option.value) === savedTrack)) {
            this.selectedTrack = savedTrack;
            this.elements.trackFilter.value = savedTrack;
        }
    }

    /**
     * Setup custom select components
     */
    setupCustomSelects() {
        // Track filter custom select
        if (this.elements.trackFilterUI) {
            const trackOptions = FilterOptionsService.getTrackOptions();
            const trackSelect = new CustomSelect('track-filter-ui', trackOptions, async (value, opts) => {
                this.selectedTrack = value;
                PageFilterState.write('drivers', 'track', value);
                if (this.elements.trackFilter) {
                    this.elements.trackFilter.value = value;
                }
                if (this.lastSearchTerm) {
                    this._searchSource = 'filter';
                    await this.searchDriver(this.lastSearchTerm);
                    if (opts?.source === 'user') {
                      this.trackDriverFilterUsage('track', value || '', this.allResults.length);
                    }
                }
            });
            if (this.selectedTrack && trackSelect) {
                trackSelect.setValue(this.selectedTrack, { notify: false, source: 'restore' });
            }
        }

        // Class filter custom select
        if (this.elements.classFilter && this.elements.classFilterUI) {
            // Get superclass options first
            const superclassOptions = FilterOptionsService.getSuperclassOptions();
            
            // Get regular class options
            const classOptions = FilterOptionsService.getClassOptionsFromCarsData();
            
            // Combine: All classes, then Category: superclass entries, then regular classes
            const allOptions = [{ value: '', label: 'All classes' }]
                .concat(superclassOptions)
                .concat(classOptions);
            
            const classFilterElementId = document.getElementById('track-class-filter-ui')
                ? 'track-class-filter-ui'
                : 'class-filter-ui';

            const classSelect = new CustomSelect(classFilterElementId, allOptions, async (value, opts) => {
                this.selectedClass = value; // Store directly in the class property
                PageFilterState.write('drivers', 'class', value);
                // Re-search with the last search term if we have one
                if (this.lastSearchTerm) {
                    this._searchSource = 'filter';
                    await this.searchDriver(this.lastSearchTerm);
                    if (opts?.source === 'user') {
                      this.trackDriverFilterUsage('class', value || '', this.allResults.length);
                    }
                }
            });
            if (this.selectedClass && classSelect) {
                classSelect.setValue(this.selectedClass, { notify: false, source: 'restore' });
            }
        }

        // Wheel filter custom select
        const wheelFilterEl = document.getElementById('driver-wheel-filter-ui');
        if (wheelFilterEl) {
            const wheelBadge = R3ECarUtils.wheelBadge;
            const wheelOptions = [
                { value: '', label: 'All wheels' },
                { value: 'gt', label: 'GT', labelHtml: wheelBadge('gt') },
                { value: 'round', label: 'Round', labelHtml: wheelBadge('round') },
                { value: 'round flat', label: 'Round flat', labelHtml: wheelBadge('round flat') },
                { value: 'round_and_roundflat', label: 'Round & Round flat', labelHtml: `${wheelBadge('round')} + ${wheelBadge('round flat')}` }
            ];

            const wheelSelect = new CustomSelect('driver-wheel-filter-ui', wheelOptions, async (value, opts) => {
                this.selectedWheel = value;
                PageFilterState.write('drivers', 'wheel', value);
                if (this.lastSearchTerm) {
                    this._searchSource = 'filter';
                    await this.searchDriver(this.lastSearchTerm);
                    if (opts?.source === 'user') {
                        this.trackDriverFilterUsage('wheel', value || '', this.allResults.length);
                    }
                }
            }, { searchable: false });
            const savedWheel = String(this.savedFilters.wheel || '');
            if (wheelOptions.some(option => option.value === savedWheel)) {
                this.selectedWheel = savedWheel;
                if (savedWheel && wheelSelect) {
                    wheelSelect.setValue(savedWheel, { notify: false, source: 'restore' });
                }
            }
        }
    }

    /**
     * Setup event listeners
     */
    setupEventListeners() {
        // Live search as user types (with debounce)
        this.elements.driverSearch.addEventListener('input', (e) => {
            const searchTerm = e.target.value.trim();
            this.currentSearchId++;
            
            // Clear previous timer
            if (this.searchDebounceTimer) {
                clearTimeout(this.searchDebounceTimer);
            }
            
            // Clear results if less than minimum length
            if (searchTerm.length < this.minSearchLength) {
                this.elements.resultsContainer.innerHTML = '';
                if (searchTerm.length === 0) {
                    this.lastSearchTerm = '';
                    R3EUtils.updateUrlParam('driver', '');
                    R3EUtils.updateUrlParam('query', '');
                    // Notify listeners (Hall of Fame) after URL cleanup.
                    this.elements.driverSearch.dispatchEvent(new Event('change', { bubbles: true }));
                }
                return;
            }
            
            // Debounce: wait 300ms after user stops typing
            this.searchDebounceTimer = setTimeout(async () => {
                this._searchSource = 'input';
                R3EUtils.updateUrlParam('driver', searchTerm);
                await this.searchDriver(searchTerm);
            }, 300);
        });
        
        // Search input enter key (immediate search, no debounce)
        this.elements.driverSearch.addEventListener('keypress', async (e) => {
            if (e.key === 'Enter') {
                const searchTerm = this.elements.driverSearch.value.trim();
                if (searchTerm.length < this.minSearchLength) return;
                
                // Cancel debounced search
                if (this.searchDebounceTimer) {
                    clearTimeout(this.searchDebounceTimer);
                }
                
                // Close keyboard on mobile
                e.target.blur();
                
                this._searchSource = 'enter';
                R3EUtils.updateUrlParam('driver', searchTerm);
                await this.searchDriver(searchTerm);
            }
        });

        // Delegated sort handler for table header clicks (data-sort-key attribute)
        if (this.elements.resultsContainer) {
            this.elements.resultsContainer.addEventListener('click', (e) => {
                const th = e.target.closest('th[data-sort-key]');
                if (th) this.sortDriverGroups(th.getAttribute('data-sort-key'));
            });
        }

        // Class filter change handler
        if (this.elements.classFilter) {
            this.elements.classFilter.addEventListener('change', async () => {
                const searchTerm = this.elements.driverSearch.value.trim();
                if (!searchTerm) return;
                this._searchSource = 'filter';
                await this.searchDriver(searchTerm);
                this.trackDriverFilterUsage('class', this.selectedClass || this.elements.classFilter.value || '', this.allResults.length);
            });
        }

        // Track filter change handler
        if (this.elements.trackFilter) {
            this.elements.trackFilter.addEventListener('change', async () => {
                const searchTerm = this.elements.driverSearch.value.trim();
                if (!searchTerm) return;
                this._searchSource = 'filter';
                await this.searchDriver(searchTerm);
                this.trackDriverFilterUsage('track', this.selectedTrack || this.elements.trackFilter.value || '', this.allResults.length);
            });
        }
    }

    /**
     * Track explicit filter usage on Driver Info page.
     * @param {string} filterName - Changed filter name
     * @param {string} filterValue - Selected filter value
     * @param {number} resultCount - Result count after filter application
     */
    trackDriverFilterUsage(filterName, filterValue, resultCount) {
        if (typeof R3EAnalytics === 'undefined' || typeof R3EAnalytics.track !== 'function') return;

        R3EAnalytics.track('driver info filter changed', {
            filter_name: filterName,
            filter_value: filterValue || '',
            track_filter: this.selectedTrack || '',
            class_filter: this.selectedClass || '',
            wheel_filter: this.selectedWheel || '',
            search_term: this.lastSearchTerm || '',
            result_count: resultCount || 0,
            has_search_term: !!this.lastSearchTerm
        });
    }

    /**
     * Track when a driver search is performed.
     * @param {string} searchTerm - Raw term searched by the user
     */
    trackSearchPerformed(searchTerm) {
        if (typeof R3EAnalytics === 'undefined' || typeof R3EAnalytics.track !== 'function') return;

        R3EAnalytics.track('driver search performed', {
            search_term: searchTerm || '',
            track_filter: this.selectedTrack || '',
            class_filter: this.selectedClass || '',
            source: this._searchSource || 'input'
        });
    }

    /**
     * Handle URL driver parameter on page load
     */
    handleUrlDriverParam() {
        const driver = R3EUtils.getUrlParam('driver') || R3EUtils.getUrlParam('query');
        this._urlPathId = R3EUtils.getUrlParam('id') || '';
        if (driver && this.elements.driverSearch) {
            this.elements.driverSearch.value = driver;
            this._searchSource = 'url';
            this.searchDebounceTimer = setTimeout(() => { this.searchDriver(driver); }, 50);
        }
    }

    /**
     * Search for driver in the leaderboards
     * @param {string} driverName - Driver name to search
     */
    async searchDriver(driverName) {
        this.lastSearchTime = Date.now();
        this.lastSearchTerm = driverName; // Store the search term
        this.trackSearchPerformed(driverName);
        
        // Increment search ID to track this request and discard outdated results
        const searchId = ++this.currentSearchId;
        
        await TemplateHelper.showLoading(this.elements.resultsContainer, 'Searching...');
        
        try {
            // Get current filters
            const selectedTrack = this.selectedTrack || '';
            const selectedClass = this.selectedClass || '';
            
            // Search using data service
            const results = await dataService.searchDriver(driverName, {
                trackId: selectedTrack,
                className: selectedClass
            });
            
            // Discard results if a newer search has started
            if (searchId !== this.currentSearchId) {
                return;
            }
            
            // Sort results by MP position (ascending) when multiple drivers have the same name
            this.sortResultsByMpPosition(results);

            // Apply wheel filter client-side (entries have car_class, we match against CARS_DATA)
            const wheelFiltered = this.selectedWheel
                ? this._applyWheelFilter(results, this.selectedWheel)
                : results;
            
            // Filter to a specific pathId when navigating from detail page
            const filteredResults = this._urlPathId
                ? wheelFiltered.filter(g => String(g.pathId || '') === this._urlPathId) 
                : wheelFiltered;
            // Clear the URL pathId after first use so subsequent searches are unfiltered
            this._urlPathId = '';

            this.allResults = filteredResults.length > 0 ? filteredResults : wheelFiltered;
            this.currentPage = 1;
            this.displayResults(this.allResults, searchId);

            // Analytics: log when a single driver result is displayed.
            if (typeof R3EAnalytics !== 'undefined' && typeof R3EAnalytics.track === 'function' && results.length === 1) {
                const driverResult = results[0];
                const driverDisplayName = driverResult.driver || driverName;
                R3EAnalytics.track('driver search result viewed', {
                    search_term: driverName,
                    driver_name: driverDisplayName,
                    track_filter: selectedTrack,
                    class_filter: selectedClass,
                    source: this._searchSource || 'input'
                });
            }
        } catch (error) {
            if (searchId !== this.currentSearchId) return;
            console.error('Search error:', error);
            this.displayError(error.message);
        }
    }

    updateLapTimeCells(changedEntries) {
        const rows = this.elements.resultsContainer.querySelectorAll('tr.driver-data-row');
        changedEntries.forEach(({ entry, originalLapTime }) => {
            const trackId = String(entry.track_id || entry.TrackID || entry.trackId || entry['Track ID'] || '');
            const classId = String(entry.class_id || entry.ClassID || entry.classId || entry['Class ID'] || '');
            const lapTime = entry.LapTime || entry['Lap Time'] || entry.lap_time || entry.laptime || entry.Time || '';
            rows.forEach(row => {
                if (row.getAttribute('data-trackid') !== trackId ||
                    row.getAttribute('data-classid') !== classId ||
                    row.getAttribute('data-time') !== originalLapTime) return;

                const lapCell = row.querySelector('.lap-time-cell');
                if (lapCell) {
                    lapCell.outerHTML = tableRenderer.renderLapTimeCell(lapTime);
                }
                const percentageCell = row.querySelector('.gap-percent-cell');
                if (percentageCell) {
                    percentageCell.outerHTML = tableRenderer.renderGapPercentCell(entry);
                }
                row.setAttribute('data-time', lapTime);
            });
        });
    }

    /**
     * Display search results
     * @param {Array} data - Search results
     * @param {number} searchId - Search request ID to verify this is the latest search
     */
    async displayResults(data, searchId) {
        const activeSearchId = typeof searchId === 'number' ? searchId : this.currentSearchId;

        // Discard results if a newer search has started
        if (activeSearchId !== this.currentSearchId) {
            return;
        }
        
        if (!Array.isArray(data)) {
            this.displayError('Invalid response format');
            return;
        }
        
        if (data.length === 0) {
            // Only show "no results" if enough time has passed since last search
            const timeSinceSearch = Date.now() - this.lastSearchTime;
            if (timeSinceSearch < 500) {
                await TemplateHelper.showLoading(this.elements.resultsContainer);
                // Schedule showing "no results" after the delay
                setTimeout(async () => {
                    if (this.elements.resultsContainer.innerHTML.includes('Loading')) {
                        await TemplateHelper.showNoResults(this.elements.resultsContainer);
                    }
                }, 500 - timeSinceSearch);
                return;
            }
            await TemplateHelper.showNoResults(this.elements.resultsContainer);
            return;
        }
        
        // Paginate driver groups
        const totalDrivers = data.length;
        const totalPages = Math.ceil(totalDrivers / this.itemsPerPage);
        const startIndex = (this.currentPage - 1) * this.itemsPerPage;
        const endIndex = Math.min(startIndex + this.itemsPerPage, totalDrivers);
        const paginatedDrivers = data.slice(startIndex, endIndex);
        const renderedPage = this.currentPage;
        if (typeof window.dataService?.enrichLapTimeGaps === 'function') {
            const visibleEntries = paginatedDrivers.flatMap(group => group.entries || []);
            window.dataService.enrichLapTimeGaps(visibleEntries)
                .then(changedEntries => {
                    if (changedEntries.length === 0 ||
                        activeSearchId !== this.currentSearchId ||
                        this.allResults !== data ||
                        this.currentPage !== renderedPage) return;

                    this.updateLapTimeCells(changedEntries);
                    if (this.currentSortBy === 'gapPercent') {
                        this.displayResults(this.allResults, activeSearchId);
                    }
                })
                .catch(error => console.error('Unable to enrich driver lap times:', error));
        }
        
        // Calculate total entries shown
        let totalEntriesShown = 0;
        paginatedDrivers.forEach(g => { 
            totalEntriesShown += Array.isArray(g.entries) ? g.entries.length : 0; 
        });
        
        // Get keys from first entry
        let keys = [];
        if (paginatedDrivers.length > 0 && 
            Array.isArray(paginatedDrivers[0].entries) && 
            paginatedDrivers[0].entries.length > 0) {
            const dataKeys = Object.keys(paginatedDrivers[0].entries[0]);
            const hasTrackId = dataKeys.some(key => ['track_id', 'TrackID', 'trackId', 'Track ID'].includes(key));
            const hasTrackColumn = dataKeys.some(key => ['Track', 'track', 'TrackName', 'track_name'].includes(key));
            const keysForDisplay = hasTrackId && !hasTrackColumn ? dataKeys.concat('track') : dataKeys;
            // Use ColumnConfig if available for proper column ordering
            if (window.ColumnConfig) {
                keys = window.ColumnConfig.getOrderedColumns(keysForDisplay, { addSynthetic: true });
            } else {
                // Fallback to tableRenderer method
                keys = tableRenderer.filterAndSortKeys(keysForDisplay);
            }
        }
        
        // Render table
        const tableHTML = tableRenderer.renderDriverGroupedTable(paginatedDrivers, keys, this.currentSortBy);
        
        // Generate pagination HTML
        let paginationHTML = '';
        if (totalPages > 1) {
            paginationHTML = this.generatePaginationHTML(
                startIndex, endIndex, totalDrivers, totalEntriesShown, 
                this.currentPage, totalPages
            );
        }
        
        this.elements.resultsContainer.innerHTML = tableHTML + paginationHTML;
        this._wireClassHighlight();
    }

    /**
     * Wire hover highlighting for rows sharing the same car class
     */
    /**
     * Apply wheel filter to driver search results (client-side).
     * Filters entries within each driver group and removes groups with no remaining entries.
     * @param {Array} results - Array of driver result groups
     * @param {string} wheelFilter - Selected wheel filter value
     * @returns {Array} Filtered results
     */
    _applyWheelFilter(results, wheelFilter) {
        if (!wheelFilter || !Array.isArray(results)) return results;

        const filtered = [];
        for (const group of results) {
            if (!Array.isArray(group.entries)) {
                filtered.push(group);
                continue;
            }
            const matchingEntries = group.entries.filter(entry => {
                return FilterOptionsService.matchesWheelFilter(entry, wheelFilter);
            });
            if (matchingEntries.length > 0) {
                filtered.push({ ...group, entries: matchingEntries });
            }
        }
        return filtered;
    }

    _wireClassHighlight() {
        const table = this.elements.resultsContainer.querySelector('table');
        if (!table) return;
        const tbody = table.querySelector('tbody');
        if (!tbody) return;

        // Skip if only 1 unique class
        const classes = new Set();
        for (const row of tbody.querySelectorAll('tr[data-class]')) {
            const c = row.getAttribute('data-class');
            if (c) classes.add(c);
            if (classes.size > 1) break;
        }
        if (classes.size <= 1) return;

        let highlightedClass = null;

        const clearHighlight = () => {
            if (!highlightedClass) return;
            highlightedClass = null;
            tbody.querySelectorAll('tr.class-row-highlight')
                .forEach(r => r.classList.remove('class-row-highlight'));
        };

        tbody.addEventListener('mouseenter', (e) => {
            const row = e.target.closest('tr[data-class]');
            if (!row) return;
            const cls = row.getAttribute('data-class');
            if (!cls || cls === highlightedClass) return;
            clearHighlight();
            highlightedClass = cls;
            const escapedCls = CSS.escape(cls);
            tbody.querySelectorAll(`tr[data-class="${escapedCls}"]`)
                .forEach(r => r.classList.add('class-row-highlight'));
        }, true);

        tbody.addEventListener('mouseleave', clearHighlight);
    }

    /**
     * Generate pagination HTML
     */
    generatePaginationHTML(startIndex, endIndex, totalDrivers, totalEntriesShown, currentPage, totalPages) {
        const infoText = `Showing drivers ${startIndex + 1}-${endIndex} of ${totalDrivers} (${totalEntriesShown} total entries)`;
        return window.generatePaginationHTML({ startIndex, endIndex, total: totalDrivers, currentPage, totalPages, onPageChange: 'goToPage', infoText });
    }

    /**
     * Display error message
     * @param {string} message - Error message
     */
    displayError(message) {
        const escaped = String(message || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
        this.elements.resultsContainer.innerHTML = `
            <div class="error">
                <strong>Error:</strong> ${escaped}
            </div>
        `;
    }

    /**
     * Go to specific page
     * @param {number} page - Page number
     */
    goToPage(page) {
        this.currentPage = page;
        this.displayResults(this.allResults);
        this.elements.resultsContainer.scrollIntoView({ behavior: 'smooth', block: 'start' });

        if (typeof R3EAnalytics !== 'undefined' && typeof R3EAnalytics.track === 'function') {
            const totalPages = Math.max(1, Math.ceil((this.allResults || []).length / this.itemsPerPage));
            R3EAnalytics.track('driver pagination changed', {
                page_number: this.currentPage,
                total_pages: totalPages,
                result_count: (this.allResults || []).length,
                search_term: this.lastSearchTerm || '',
                track_filter: this.selectedTrack || '',
                class_filter: this.selectedClass || ''
            });
        }
    }
    
    /**
     * Sort driver groups by gap time, lap time, gap percentage, position, or date
     * @param {string} sortBy - Sort key: 'gap', 'lapTime', 'gapPercent', 'position', or 'date_time'
     */
    sortDriverGroups(sortBy) {
        const previousSortBy = this.currentSortBy;
        if (sortBy === 'lapTimeToggle') {
            sortBy = window.TableSortService.getNextLapTimeSort(this.currentSortBy);
        }
        if (this.currentSortBy === sortBy) return; // Already sorted by this
        this.currentSortBy = sortBy;
        this.saveSortPreference(sortBy); // Save preference to localStorage
        this.displayResults(this.allResults);

        if (typeof R3EAnalytics !== 'undefined' && typeof R3EAnalytics.track === 'function') {
            R3EAnalytics.track('driver sort changed', {
                sort_by: sortBy,
                previous_sort_by: previousSortBy,
                result_count: (this.allResults || []).length,
                search_term: this.lastSearchTerm || '',
                track_filter: this.selectedTrack || '',
                class_filter: this.selectedClass || ''
            });
        }
    }
}

// Auto-initialize when DOM is fully ready.
// With deferred scripts, readyState can be 'interactive' before dependent data scripts run.
if (document.readyState === 'complete') {
    window.driverSearch = new DriverSearch();
} else {
    document.addEventListener('DOMContentLoaded', () => {
        window.driverSearch = new DriverSearch();
    }, { once: true });
}
