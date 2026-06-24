document.addEventListener('DOMContentLoaded', () => {
    // App State
    let allNotes = [];
    let activeType = 'all';
    let searchQuery = '';
    let sortOrder = 'desc';

    // DOM Elements
    const refreshBtn = document.getElementById('refreshBtn');
    const notesContainer = document.getElementById('notesContainer');
    const searchInput = document.getElementById('searchInput');
    const typeFilterSelect = document.getElementById('typeFilter');
    const sortOrderSelect = document.getElementById('sortOrder');
    const quickTags = document.querySelectorAll('.tag-filter');
    
    // Status Bar Elements
    const cacheDot = document.getElementById('cacheDot');
    const cacheStatus = document.getElementById('cacheStatus');
    const lastCheckedText = document.getElementById('lastCheckedText');
    const countText = document.getElementById('countText');

    // Theme Elements
    const themeToggle = document.getElementById('themeToggle');
    const sunIcon = themeToggle.querySelector('.sun-icon');
    const moonIcon = themeToggle.querySelector('.moon-icon');

    // Modal Elements
    const tweetModal = document.getElementById('tweetModal');
    const closeModal = document.getElementById('closeModal');
    const tweetTextarea = document.getElementById('tweetTextarea');
    const charCounter = document.getElementById('charCounter');
    const progressCircle = document.getElementById('progressCircle');
    const copyTweetBtn = document.getElementById('copyTweetBtn');
    const sendTweetBtn = document.getElementById('sendTweetBtn');

    // Toast Elements
    const toast = document.getElementById('toast');
    const toastMsg = document.getElementById('toastMsg');

    // Circle circumference for character progress (2 * PI * r = 2 * 3.14159 * 8 = 50.26)
    const CIRCUMFERENCE = 50.26;

    // Initialize Theme
    const savedTheme = localStorage.getItem('theme') || 'dark';
    setTheme(savedTheme);

    // Fetch notes on page load
    fetchNotes(false);

    // Event Listeners
    refreshBtn.addEventListener('click', () => fetchNotes(true));
    searchInput.addEventListener('input', debounce(handleSearch, 300));
    typeFilterSelect.addEventListener('change', handleTypeSelect);
    sortOrderSelect.addEventListener('change', handleSortSelect);
    themeToggle.addEventListener('click', toggleTheme);
    closeModal.addEventListener('click', () => toggleModal(false));
    
    // Quick Tag Filter clicks
    quickTags.forEach(tag => {
        tag.addEventListener('click', (e) => {
            quickTags.forEach(t => t.classList.remove('active'));
            tag.classList.add('active');
            
            const selectedType = tag.getAttribute('data-type');
            activeType = selectedType;
            typeFilterSelect.value = selectedType;
            
            filterAndRender();
        });
    });

    // Close modal when clicking outside content
    tweetModal.addEventListener('click', (e) => {
        if (e.target === tweetModal) toggleModal(false);
    });

    // Character counter listener for textarea
    tweetTextarea.addEventListener('input', updateCharCount);

    // Copy tweet text to clipboard
    copyTweetBtn.addEventListener('click', () => {
        navigator.clipboard.writeText(tweetTextarea.value)
            .then(() => {
                showToast('Tweet copied to clipboard!', 'success');
            })
            .catch(() => {
                showToast('Failed to copy text', 'info');
            });
    });

    // Open Twitter/X composer
    sendTweetBtn.addEventListener('click', () => {
        const text = tweetTextarea.value;
        if (text.length > 280) {
            showToast('Tweet exceeds 280 characters limit!', 'info');
            return;
        }
        const twitterUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}`;
        window.open(twitterUrl, '_blank');
        toggleModal(false);
        showToast('Opened Twitter/X Composer', 'success');
    });

    // Debounce function to limit query speed
    function debounce(func, delay) {
        let timeout;
        return function(...args) {
            clearTimeout(timeout);
            timeout = setTimeout(() => func.apply(this, args), delay);
        };
    }

    // Set Theme (light or dark)
    function setTheme(theme) {
        document.documentElement.setAttribute('data-theme', theme);
        localStorage.setItem('theme', theme);
        
        if (theme === 'dark') {
            sunIcon.style.display = 'none';
            moonIcon.style.display = 'inline-block';
        } else {
            sunIcon.style.display = 'inline-block';
            moonIcon.style.display = 'none';
        }
    }

    function toggleTheme() {
        const currentTheme = document.documentElement.getAttribute('data-theme');
        const nextTheme = currentTheme === 'dark' ? 'light' : 'dark';
        setTheme(nextTheme);
    }

    // Show dynamic toast notifications
    function showToast(message, type = 'success') {
        toastMsg.textContent = message;
        toast.className = `toast toast-${type} active`;
        
        // Customize icon based on type
        const svg = toast.querySelector('svg');
        if (type === 'success') {
            svg.innerHTML = '<polyline points="20 6 9 17 4 12"></polyline>';
        } else {
            svg.innerHTML = '<circle cx="12" cy="12" r="10"></circle><line x1="12" y1="16" x2="12" y2="12"></line><line x1="12" y1="8" x2="12.01" y2="8"></line>';
        }

        setTimeout(() => {
            toast.classList.remove('active');
        }, 3000);
    }

    // Show/Hide loading skeleton shimmers
    function showLoadingState(isLoading) {
        if (isLoading) {
            refreshBtn.classList.add('loading');
            refreshBtn.disabled = true;
            notesContainer.innerHTML = `
                <div class="shimmer-card shimmer"></div>
                <div class="shimmer-card shimmer"></div>
                <div class="shimmer-card shimmer"></div>
            `;
        } else {
            refreshBtn.classList.remove('loading');
            refreshBtn.disabled = false;
        }
    }

    // Fetch data from Flask API
    function fetchNotes(forceRefresh = false) {
        showLoadingState(true);
        const url = `/api/notes${forceRefresh ? '?refresh=true' : ''}`;

        fetch(url)
            .then(res => {
                if (!res.ok) throw new Error('Failed to load release notes');
                return res.json();
            })
            .then(data => {
                if (data.success) {
                    allNotes = data.notes;
                    
                    // Update cache / sync statuses
                    updateStatusBar(data);
                    
                    // Trigger filter & render
                    filterAndRender();
                    
                    if (forceRefresh) {
                        showToast('Feed refreshed successfully!', 'success');
                    }
                } else {
                    throw new Error(data.error || 'Unknown API error');
                }
            })
            .catch(err => {
                console.error(err);
                notesContainer.innerHTML = `
                    <div class="empty-state">
                        <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                            <circle cx="12" cy="12" r="10"></circle>
                            <line x1="12" y1="8" x2="12" y2="12"></line>
                            <line x1="12" y1="16" x2="12.01" y2="16"></line>
                        </svg>
                        <h3>Failed to Load Feed</h3>
                        <p>${err.message}</p>
                        <button id="retryBtn" class="btn btn-primary" style="margin-top: 1rem;">Retry Fetch</button>
                    </div>
                `;
                document.getElementById('retryBtn')?.addEventListener('click', () => fetchNotes(false));
                
                cacheDot.className = 'status-dot stale';
                cacheStatus.textContent = 'Connection Error';
            })
            .finally(() => {
                showLoadingState(false);
            });
    }

    // Update Status elements
    function updateStatusBar(data) {
        const timeNow = new Date();
        const timeStr = timeNow.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
        lastCheckedText.textContent = `Last Checked: ${timeStr}`;
        
        if (data.fallback) {
            cacheDot.className = 'status-dot stale';
            cacheStatus.textContent = 'Server Offline (Cached Data)';
        } else if (data.cached) {
            cacheDot.className = 'status-dot';
            cacheStatus.textContent = 'Sync Status: Cached';
        } else {
            cacheDot.className = 'status-dot';
            cacheStatus.textContent = 'Sync Status: Live Feed Updated';
        }
    }

    // Filter controls actions
    function handleSearch(e) {
        searchQuery = e.target.value;
        filterAndRender();
    }

    function handleTypeSelect(e) {
        activeType = e.target.value;
        
        // Update quick filter tabs style
        quickTags.forEach(tag => {
            if (tag.getAttribute('data-type') === activeType) {
                tag.classList.add('active');
            } else {
                tag.classList.remove('active');
            }
        });
        
        filterAndRender();
    }

    function handleSortSelect(e) {
        sortOrder = e.target.value;
        filterAndRender();
    }

    // Perform filter + sort + render notes
    function filterAndRender() {
        let filtered = [...allNotes];

        // 1. Search Query Filter
        if (searchQuery.trim() !== '') {
            const query = searchQuery.toLowerCase().trim();
            filtered = filtered.filter(note => 
                note.content_text.toLowerCase().includes(query) ||
                note.type.toLowerCase().includes(query) ||
                note.date.toLowerCase().includes(query)
            );
        }

        // 2. Type Tag Filter
        if (activeType !== 'all') {
            if (activeType === 'other') {
                // 'other' includes types that aren't the standard 4
                const standards = ['feature', 'change', 'deprecation', 'fix'];
                filtered = filtered.filter(note => !standards.includes(note.type.toLowerCase()));
            } else {
                filtered = filtered.filter(note => note.type.toLowerCase() === activeType);
            }
        }

        // 3. Sorting
        // The raw feed is in descending order. If sortOrder is 'asc', reverse it.
        if (sortOrder === 'asc') {
            filtered.reverse();
        }

        // Update count tag
        countText.textContent = `Showing ${filtered.length} update${filtered.length === 1 ? '' : 's'}`;

        renderCards(filtered);
    }

    // Render Cards in Container
    function renderCards(notes) {
        if (notes.length === 0) {
            notesContainer.innerHTML = `
                <div class="empty-state">
                    <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                        <circle cx="11" cy="11" r="8"></circle>
                        <line x1="21" y1="21" x2="16.65" y2="16.65"></line>
                    </svg>
                    <h3>No Release Notes Found</h3>
                    <p>Try modifying your filters or search query.</p>
                </div>
            `;
            return;
        }

        notesContainer.innerHTML = '';

        notes.forEach(note => {
            // Determine type class
            let typeClass = 'badge-default';
            const typeLower = note.type.toLowerCase();
            if (typeLower === 'feature') typeClass = 'badge-feature';
            else if (typeLower === 'change') typeClass = 'badge-change';
            else if (typeLower === 'deprecation') typeClass = 'badge-deprecation';
            else if (typeLower === 'fix') typeClass = 'badge-fix';

            const card = document.createElement('article');
            card.className = 'note-card';
            card.innerHTML = `
                <div class="card-header">
                    <div class="card-meta">
                        <span class="note-badge ${typeClass}">${note.type}</span>
                        <span class="note-date">
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                                <rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect>
                                <line x1="16" y1="2" x2="16" y2="6"></line>
                                <line x1="8" y1="2" x2="8" y2="6"></line>
                                <line x1="3" y1="10" x2="21" y2="10"></line>
                            </svg>
                            ${note.date}
                        </span>
                    </div>
                    <div class="card-actions">
                        <a href="${note.link}" target="_blank" class="btn btn-secondary btn-card-source" title="View official release notes">
                            Source
                            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                                <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path>
                                <polyline points="15 3 21 3 21 9"></polyline>
                                <line x1="10" y1="14" x2="21" y2="3"></line>
                            </svg>
                        </a>
                        <button class="btn btn-tweet btn-card-tweet" data-id="${note.id}">
                            <svg width="12" height="12" fill="currentColor" viewBox="0 0 24 24">
                                <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"></path>
                            </svg>
                            Tweet
                        </button>
                    </div>
                </div>
                <div class="card-content">
                    ${note.content_html}
                </div>
            `;

            // Attach event listener for the tweet button
            const tweetBtn = card.querySelector('.btn-card-tweet');
            tweetBtn.addEventListener('click', () => openTweetModal(note));

            notesContainer.appendChild(card);
        });
    }

    // Open/Close Tweet modal helper
    function toggleModal(show) {
        if (show) {
            tweetModal.classList.add('active');
            document.body.style.overflow = 'hidden'; // Prevent main page scrolling
        } else {
            tweetModal.classList.remove('active');
            document.body.style.overflow = '';
        }
    }

    // Populate and open tweet composer
    function openTweetModal(note) {
        tweetTextarea.value = note.tweet_text;
        updateCharCount();
        toggleModal(true);
    }

    // Calculate characters and update progress circle UI
    function updateCharCount() {
        const count = tweetTextarea.value.length;
        const remaining = 280 - count;
        
        charCounter.textContent = remaining;
        
        // Counter exceeded warning styling
        if (remaining < 0) {
            charCounter.classList.add('exceeded');
        } else {
            charCounter.classList.remove('exceeded');
        }

        // Calculate progress stroke dashoffset
        // Math.min is used to cap progress color, Math.max is used so stroke doesn't reverse
        const percentage = Math.min(100, (count / 280) * 100);
        const offset = CIRCUMFERENCE - (percentage / 100) * CIRCUMFERENCE;
        progressCircle.style.strokeDashoffset = Math.max(0, offset);

        // Progress circle coloring classes based on remaining chars
        const circleContainer = document.querySelector('.character-circle');
        if (remaining < 0) {
            circleContainer.className = 'character-circle danger';
        } else if (remaining <= 20) {
            circleContainer.className = 'character-circle warning';
        } else {
            circleContainer.className = 'character-circle';
        }
    }
});
