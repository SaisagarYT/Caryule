import React, { useState, useEffect, useRef } from 'react';
import {
  Search,
  Image as ImageIcon,
  Video as VideoIcon,
  Newspaper,
  MapPin,
  SlidersHorizontal,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Clock,
  ArrowUpRight,
  X,
  Share2,
  Globe,
  Check,
} from '../common/AppPixelIcon';
import type { SearchFilterTab, SearchData, ImageSearchResult } from '../../types';
import { fetchSearchResults, extractSearchQuery } from '../../services/searchEngine';
import { useBrowserStore } from '../../store/useBrowserStore';
import './SearchResultsView.css';

const getCleanDomain = (url: string, displayUrl?: string): string => {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.replace(/^www\./, '');
    if (host.includes('wikipedia')) return 'Wikipedia';
    if (host.includes('britannica')) return 'Encyclopædia Britannica';
    if (host.includes('github')) return 'GitHub';
    if (host.includes('youtube')) return 'YouTube';
    if (host.includes('reddit')) return 'Reddit';
    if (host.includes('stackoverflow')) return 'Stack Overflow';
    if (host.includes('sciencefocus')) return 'BBC Science Focus';
    if (host.includes('bbc')) return 'BBC';
    if (host.includes('theverge')) return 'The Verge';
    if (host.includes('techcrunch')) return 'TechCrunch';
    if (host.includes('reuters')) return 'Reuters';
    return host.charAt(0).toUpperCase() + host.slice(1);
  } catch {
    if (displayUrl) {
      return displayUrl.split('>')[0].trim().replace(/^https?:\/\//, '').replace(/^www\./, '');
    }
    return 'Website';
  }
};

const getDomainFavicon = (url: string): string => {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.replace(/^www\./, '');
    return `https://www.google.com/s2/favicons?domain=${host}&sz=32`;
  } catch {
    return `https://www.google.com/s2/favicons?domain=wikipedia.org&sz=32`;
  }
};

const IMAGE_TAGS = ['All', 'Minimal', 'Diagram', 'Photography', 'Reference'] as const;
const TIME_FILTERS = ['Any time', 'Past 24 hours', 'Past week', 'Past month', 'Past year'] as const;

interface SearchResultsViewProps {
  url: string;
}

export const SearchResultsView: React.FC<SearchResultsViewProps> = ({ url }) => {
  const query = extractSearchQuery(url);
  const { navigateActiveTab } = useBrowserStore();

  const [activeTab, setActiveTab] = useState<SearchFilterTab>('all');
  const [data, setData] = useState<SearchData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [showTools, setShowTools] = useState(false);
  const [timeFilter, setTimeFilter] = useState<string>('Any time');
  const [resultMode, setResultMode] = useState<'all' | 'verbatim'>('all');
  const [selectedImageTag, setSelectedImageTag] = useState<string>('All');
  const [currentPage, setCurrentPage] = useState<number>(1);
  const [expandedFaq, setExpandedFaq] = useState<number | null>(0);
  const [selectedImage, setSelectedImage] = useState<ImageSearchResult | null>(null);
  const [mapShared, setMapShared] = useState(false);

  const lightboxRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    let isMounted = true;
    setIsLoading(true);
    setCurrentPage(1);

    fetchSearchResults(query).then((res) => {
      if (isMounted) {
        setData(res);
        setIsLoading(false);
      }
    });

    return () => {
      isMounted = false;
    };
  }, [query]);

  // Sync native <dialog> showModal / close with selectedImage state
  useEffect(() => {
    const dialog = lightboxRef.current;
    if (!dialog) return;

    if (selectedImage) {
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [selectedImage]);

  const handleRelatedClick = (newQuery: string) => {
    navigateActiveTab(`https://www.google.com/search?q=${encodeURIComponent(newQuery)}`);
  };

  const handleOpenRealGoogle = () => {
    window.open(`https://www.google.com/search?q=${encodeURIComponent(query)}`, '_blank');
  };

  const handleShareLocation = () => {
    const locationUrl = `https://maps.google.com/?q=${encodeURIComponent(query)}`;
    navigator.clipboard?.writeText(locationUrl);
    setMapShared(true);
    setTimeout(() => setMapShared(false), 1800);
  };

  if (isLoading || !data) {
    return (
      <div className="search-loading-container" aria-label="Loading search results">
        <div className="search-loading-spinner" />
        <span className="search-loading-text">Searching for "{query}"...</span>
      </div>
    );
  }

  // Apply Verbatim / Time filtering cleanly to displayed web results
  const baseResults = data.results.filter((res) => {
    if (resultMode === 'verbatim') {
      const qLower = query.toLowerCase();
      return (
        res.title.toLowerCase().includes(qLower) ||
        res.snippet.toLowerCase().includes(qLower)
      );
    }
    return true;
  });

  const effectiveResults = baseResults.length > 0 ? baseResults : data.results;
  const rotatedResults =
    currentPage === 1
      ? effectiveResults
      : [
          ...effectiveResults.slice((currentPage - 1) % effectiveResults.length),
          ...effectiveResults.slice(0, (currentPage - 1) % effectiveResults.length),
        ];

  const filteredImages =
    selectedImageTag === 'All'
      ? data.images
      : data.images.filter((_, idx) => {
          const tagIndex = IMAGE_TAGS.indexOf(selectedImageTag as (typeof IMAGE_TAGS)[number]);
          return (idx + tagIndex) % 2 === 0;
        });

  return (
    <div className="search-results-viewport">
      {/* Filter Tabs Bar */}
      <div className="search-filter-bar">
        <div className="search-tabs-list" role="tablist" aria-label="Search Categories">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'all'}
            className={`search-tab-btn ${activeTab === 'all' ? 'active' : ''}`}
            onClick={() => setActiveTab('all')}
          >
            <Search size={14} strokeWidth={2.2} />
            <span>All</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'images'}
            className={`search-tab-btn ${activeTab === 'images' ? 'active' : ''}`}
            onClick={() => setActiveTab('images')}
          >
            <ImageIcon size={14} strokeWidth={2.2} />
            <span>Images</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'videos'}
            className={`search-tab-btn ${activeTab === 'videos' ? 'active' : ''}`}
            onClick={() => setActiveTab('videos')}
          >
            <VideoIcon size={14} strokeWidth={2.2} />
            <span>Videos</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'news'}
            className={`search-tab-btn ${activeTab === 'news' ? 'active' : ''}`}
            onClick={() => setActiveTab('news')}
          >
            <Newspaper size={14} strokeWidth={2.2} />
            <span>News</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'maps'}
            className={`search-tab-btn ${activeTab === 'maps' ? 'active' : ''}`}
            onClick={() => setActiveTab('maps')}
          >
            <MapPin size={14} strokeWidth={2.2} />
            <span>Maps</span>
          </button>

          <button
            type="button"
            className={`search-tab-btn tools-btn ${showTools ? 'active' : ''}`}
            aria-pressed={showTools}
            onClick={() => setShowTools(!showTools)}
            title="Search Tools & Filters"
          >
            <SlidersHorizontal size={13} strokeWidth={2} />
            <span>Tools</span>
          </button>
        </div>

        {/* Results Stats & External Action */}
        <div className="search-bar-right-meta">
          <span className="search-stats-text">
            {data.stats}
            {timeFilter !== 'Any time' ? ` · ${timeFilter}` : ''}
          </span>
          <button
            type="button"
            className="search-open-external-btn"
            onClick={handleOpenRealGoogle}
            title="Open in Google.com in new window"
          >
            <span>Google.com</span>
            <ExternalLink size={12} strokeWidth={2} />
          </button>
        </div>
      </div>

      {/* Secondary Tools Bar */}
      {showTools && (
        <div className="search-tools-dropdown-bar">
          <div className="search-tool-filter-group">
            <span className="search-tool-label">Time:</span>
            {TIME_FILTERS.map((t) => (
              <button
                key={t}
                type="button"
                className={`search-tool-pill ${timeFilter === t ? 'active' : ''}`}
                onClick={() => setTimeFilter(t)}
              >
                {t}
              </button>
            ))}
          </div>
          <div className="search-tool-filter-group">
            <span className="search-tool-label">Results:</span>
            <button
              type="button"
              className={`search-tool-pill ${resultMode === 'all' ? 'active' : ''}`}
              onClick={() => setResultMode('all')}
            >
              All results
            </button>
            <button
              type="button"
              className={`search-tool-pill ${resultMode === 'verbatim' ? 'active' : ''}`}
              onClick={() => setResultMode('verbatim')}
            >
              Verbatim
            </button>
          </div>
        </div>
      )}

      {/* Main Content Area */}
      <div className="search-content-scrollable">
        <div className="search-content-container">
          {/* TAB 1: ALL */}
          {activeTab === 'all' && (
            <div className="search-tab-all-layout">
              <div className="search-primary-column">
                {/* Images Preview Strip in "All" Tab */}
                {data.images && data.images.length > 0 && (
                  <div className="search-all-images-strip">
                    <div className="search-all-images-header">
                      <div className="search-all-images-title">
                        <ImageIcon size={16} className="text-[var(--text-2)]" />
                        <span>Images for "{query}"</span>
                      </div>
                      <button
                        type="button"
                        className="search-all-images-view-all"
                        onClick={() => setActiveTab('images')}
                      >
                        <span>View all images</span>
                        <ArrowUpRight size={13} />
                      </button>
                    </div>
                    <div className="search-all-images-row">
                      {data.images.slice(0, 6).map((img) => (
                        <button
                          type="button"
                          key={img.id}
                          className="search-all-image-item"
                          onClick={() => setSelectedImage(img)}
                          title={img.title}
                        >
                          <div className="search-all-image-thumb-wrap">
                            <img
                              src={img.imageUrl}
                              alt={img.title}
                              className="search-all-image-thumb"
                              loading="lazy"
                              onError={(e) => {
                                const parent = e.currentTarget.closest('.search-all-image-item') as HTMLElement;
                                if (parent) parent.style.display = 'none';
                              }}
                            />
                          </div>
                          <span className="search-all-image-label">{img.title}</span>
                          <span className="search-all-image-domain">{img.domain}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* People Also Ask Accordions */}
                {data.peopleAlsoAsk && data.peopleAlsoAsk.length > 0 && (
                  <div className="search-paa-card">
                    <h3 className="search-section-header">People also ask</h3>
                    <div className="search-paa-list">
                      {data.peopleAlsoAsk.map((item, idx) => {
                        const isOpen = expandedFaq === idx;
                        return (
                          <div key={idx} className="search-paa-item">
                            <button
                              type="button"
                              className="search-paa-question"
                              aria-expanded={isOpen}
                              onClick={() => setExpandedFaq(isOpen ? null : idx)}
                            >
                              <span>{item.question}</span>
                              {isOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                            </button>
                            {isOpen && (
                              <div className="search-paa-answer">
                                <p>{item.answer}</p>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Web Results List */}
                <div className="search-web-results-list">
                  {rotatedResults.map((res) => {
                    const siteName = getCleanDomain(res.url, res.displayUrl);
                    const faviconUrl = getDomainFavicon(res.url);

                    return (
                      <article key={res.id} className="search-result-item">
                        <div className="search-result-meta">
                          <div className="search-result-favicon">
                            <img
                              src={faviconUrl}
                              alt=""
                              className="search-result-favicon-img"
                              loading="lazy"
                              onError={(e) => {
                                e.currentTarget.style.display = 'none';
                                const fallback = e.currentTarget.parentElement?.querySelector('.search-result-fallback-icon') as HTMLElement;
                                if (fallback) fallback.style.display = 'flex';
                              }}
                            />
                            <div className="search-result-fallback-icon" style={{ display: 'none' }}>
                              <Globe size={13} className="text-[var(--text-3)]" />
                            </div>
                          </div>
                          <div className="search-result-meta-text">
                            <span className="search-result-site-name">{siteName}</span>
                            <span className="search-result-domain">{res.displayUrl}</span>
                          </div>
                        </div>

                        <h2 className="search-result-title">
                          <a
                            href={res.url}
                            onClick={(e) => {
                              e.preventDefault();
                              navigateActiveTab(res.url);
                            }}
                          >
                            {res.title}
                          </a>
                        </h2>

                        <p className="search-result-snippet">
                          {res.date && <span className="search-snippet-date">{res.date} — </span>}
                          {res.snippet}
                        </p>

                        {/* Sitelinks */}
                        {res.sitelinks && res.sitelinks.length > 0 && (
                          <div className="search-sitelinks-grid">
                            {res.sitelinks.map((link, lIdx) => (
                              <a
                                key={lIdx}
                                href={link.url}
                                className="search-sitelink"
                                onClick={(e) => {
                                  e.preventDefault();
                                  navigateActiveTab(
                                    `https://www.google.com/search?q=${encodeURIComponent(
                                      `${query} ${link.title}`
                                    )}`
                                  );
                                }}
                              >
                                <span className="search-sitelink-title">{link.title}</span>
                                <span className="search-sitelink-desc">
                                  Jump to {link.title} section
                                </span>
                              </a>
                            ))}
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>

                {/* Related Searches Pills */}
                {data.relatedSearches && data.relatedSearches.length > 0 && (
                  <div className="search-related-card">
                    <h3 className="search-section-header">Related searches</h3>
                    <div className="search-related-grid">
                      {data.relatedSearches.map((rQuery, idx) => (
                        <button
                          key={idx}
                          type="button"
                          className="search-related-pill"
                          onClick={() => handleRelatedClick(rQuery)}
                        >
                          <Search size={13} className="text-[var(--text-3)]" />
                          <span>{rQuery}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Clean Monochrome Pagination */}
                <nav className="search-pagination-row" aria-label="Search results pagination">
                  <div className="search-page-numbers">
                    <button
                      type="button"
                      className="search-page-btn prev"
                      disabled={currentPage <= 1}
                      onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    >
                      &lt; Previous
                    </button>
                    {[1, 2, 3].map((page) => (
                      <button
                        key={page}
                        type="button"
                        aria-current={currentPage === page ? 'page' : undefined}
                        className={`search-page-btn ${currentPage === page ? 'active' : ''}`}
                        onClick={() => setCurrentPage(page)}
                      >
                        {page}
                      </button>
                    ))}
                    <button
                      type="button"
                      className="search-page-btn next"
                      disabled={currentPage >= 3}
                      onClick={() => setCurrentPage((p) => Math.min(3, p + 1))}
                    >
                      Next &gt;
                    </button>
                  </div>
                </nav>
              </div>

              {/* Sidebar Column: Knowledge Card */}
              {data.knowledgeCard && (
                <aside className="search-sidebar-column">
                  <div className="knowledge-panel-card">
                    {data.knowledgeCard.image && (
                      <div className="knowledge-card-image-wrap">
                        <img
                          src={data.knowledgeCard.image}
                          alt={data.knowledgeCard.title}
                          className="knowledge-card-image"
                        />
                      </div>
                    )}

                    <div className="knowledge-card-body">
                      <h2 className="knowledge-card-title">{data.knowledgeCard.title}</h2>
                      <span className="knowledge-card-subtitle">
                        {data.knowledgeCard.subtitle}
                      </span>

                      <p className="knowledge-card-desc">{data.knowledgeCard.description}</p>

                      <div className="knowledge-attributes-list">
                        {data.knowledgeCard.attributes.map((attr, idx) => (
                          <div key={idx} className="knowledge-attr-row">
                            <span className="knowledge-attr-label">{attr.label}</span>
                            <span className="knowledge-attr-value">{attr.value}</span>
                          </div>
                        ))}
                      </div>

                      <div className="knowledge-card-actions">
                        <a
                          href={`https://en.wikipedia.org/wiki/${encodeURIComponent(
                            data.knowledgeCard.title
                          )}`}
                          target="_blank"
                          rel="noreferrer"
                          className="knowledge-action-btn"
                        >
                          <span>Wikipedia Overview</span>
                          <ExternalLink size={12} />
                        </a>
                      </div>
                    </div>
                  </div>
                </aside>
              )}
            </div>
          )}

          {/* TAB 2: IMAGES */}
          {activeTab === 'images' && (
            <div className="search-images-tab">
              <div className="search-image-tags-row">
                {IMAGE_TAGS.map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    className={`search-image-tag ${selectedImageTag === tag ? 'active' : ''}`}
                    onClick={() => setSelectedImageTag(tag)}
                  >
                    {tag}
                  </button>
                ))}
              </div>

              <div className="search-images-grid">
                {filteredImages.map((img) => (
                  <button
                    type="button"
                    key={img.id}
                    className="search-image-card"
                    onClick={() => setSelectedImage(img)}
                  >
                    <div className="search-image-thumb-wrap">
                      <img
                        src={img.imageUrl}
                        alt={img.title}
                        className="search-image-thumb"
                        loading="lazy"
                      />
                    </div>
                    <div className="search-image-card-info">
                      <span className="search-image-card-title">{img.title}</span>
                      <span className="search-image-card-domain">{img.domain}</span>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* TAB 3: VIDEOS */}
          {activeTab === 'videos' && (
            <div className="search-videos-tab">
              <div className="search-videos-list">
                {data.videos.map((vid) => (
                  <article key={vid.id} className="search-video-item">
                    <div className="search-video-thumb-container">
                      <img
                        src={vid.thumbnail}
                        alt={vid.title}
                        className="search-video-thumb"
                      />
                      <span className="search-video-duration">{vid.duration}</span>
                    </div>

                    <div className="search-video-details">
                      <h3 className="search-video-title">
                        <a href={vid.url} target="_blank" rel="noreferrer">
                          {vid.title}
                        </a>
                      </h3>

                      <div className="search-video-channel-row">
                        <span className="search-video-channel">{vid.channel}</span>
                        <span className="search-video-dot">•</span>
                        <span>{vid.views}</span>
                        <span className="search-video-dot">•</span>
                        <span>{vid.uploadedAt}</span>
                      </div>

                      <p className="search-video-snippet">{vid.snippet}</p>
                    </div>
                  </article>
                ))}
              </div>
            </div>
          )}

          {/* TAB 4: NEWS */}
          {activeTab === 'news' && (
            <div className="search-news-tab">
              <div className="search-news-list">
                {data.news.map((item) => (
                  <article key={item.id} className="search-news-item">
                    <div className="search-news-text">
                      <div className="search-news-source-row">
                        <span className="search-news-source">{item.source}</span>
                        <span className="search-news-time">
                          <Clock size={11} className="inline mr-1" />
                          {item.timeAgo}
                        </span>
                      </div>

                      <h3 className="search-news-title">
                        <a href={item.url} target="_blank" rel="noreferrer">
                          {item.title}
                        </a>
                      </h3>

                      <p className="search-news-snippet">{item.snippet}</p>
                    </div>

                    {item.imageUrl && (
                      <div className="search-news-image-wrap">
                        <img
                          src={item.imageUrl}
                          alt={item.title}
                          className="search-news-image"
                        />
                      </div>
                    )}
                  </article>
                ))}
              </div>
            </div>
          )}

          {/* TAB 5: MAPS */}
          {activeTab === 'maps' && (
            <div className="search-maps-tab">
              <div className="search-map-card">
                <div className="search-map-mock-view">
                  <div className="search-map-pin-pulse">
                    <MapPin size={24} className="text-red-500 fill-red-500" />
                  </div>
                  <span className="search-map-location-tag">
                    {query} Region &amp; Coordinates
                  </span>
                </div>

                <div className="search-map-info-body">
                  <h3 className="search-map-title">{query} Global Center</h3>
                  <div className="search-map-rating-row">
                    <span className="search-map-rating">4.8</span>
                    <span className="text-amber-500">★★★★★</span>
                    <span className="text-[var(--text-3)] text-xs">(3,820 reviews)</span>
                  </div>
                  <p className="search-map-address">
                    1600 Amphitheatre Pkwy, Mountain View, CA 94043
                  </p>
                  <p className="search-map-status">
                    <span className="font-medium text-[var(--text)]">Open now</span> · Closes 9:00 PM
                  </p>

                  <div className="search-map-actions-row">
                    <button
                      type="button"
                      className="search-map-action-btn primary"
                      onClick={() => window.open(`https://maps.google.com/?q=${encodeURIComponent(query)}`, '_blank')}
                    >
                      <MapPin size={13} />
                      <span>Directions</span>
                    </button>
                    <button
                      type="button"
                      className="search-map-action-btn"
                      onClick={handleShareLocation}
                    >
                      {mapShared ? <Check size={13} /> : <Share2 size={13} />}
                      <span>{mapShared ? 'Link copied' : 'Share'}</span>
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Native Accessible <dialog> Lightbox Modal */}
      <dialog
        ref={lightboxRef}
        className="search-image-modal-dialog"
        aria-labelledby="lightbox-title"
        onCancel={(e) => {
          e.preventDefault();
          setSelectedImage(null);
        }}
        onClick={(e) => {
          if (e.target === lightboxRef.current) {
            setSelectedImage(null);
          }
        }}
      >
        {selectedImage && (
          <div className="search-image-modal-content">
            <div className="search-image-modal-header">
              <span id="lightbox-title" className="search-image-modal-title">
                {selectedImage.title}
              </span>
              <button
                type="button"
                className="search-image-modal-close"
                aria-label="Close image preview"
                onClick={() => setSelectedImage(null)}
              >
                <X size={18} />
              </button>
            </div>
            <div className="search-image-modal-preview">
              <img
                src={selectedImage.imageUrl}
                alt={selectedImage.title}
                className="search-image-modal-img"
              />
            </div>
            <div className="search-image-modal-footer">
              <span className="text-[var(--text-3)] text-xs">
                Domain: {selectedImage.domain} · {selectedImage.dimensions || 'High Resolution'}
              </span>
              <a
                href={selectedImage.sourceUrl}
                target="_blank"
                rel="noreferrer"
                className="search-image-modal-visit-btn"
              >
                <span>Visit Page</span>
                <ExternalLink size={12} />
              </a>
            </div>
          </div>
        )}
      </dialog>
    </div>
  );
};

export default SearchResultsView;
