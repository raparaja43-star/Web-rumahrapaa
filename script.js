const menuToggle = document.querySelector('.menu-toggle');
const navLinks = document.querySelector('.nav-links');
const navOptions = document.querySelector('.nav-options');
const privateSections = [...document.querySelectorAll('#portofolio, #arsip, #ruang-rahasia, #admin')];
const locationShareButton = document.querySelector('#location-share-button');
const locationShareStatus = document.querySelector('#location-share-status');
const homepageGallery = document.querySelector('#galeri-depan');
const homepageGalleryGrid = document.querySelector('#homepage-gallery-grid');
const homepageGalleryStatus = document.querySelector('#homepage-gallery-status');
const adminLoginForm = document.querySelector('#admin-login-form');
const adminLoginStatus = document.querySelector('#admin-login-status');
const adminWorkspace = document.querySelector('#admin-workspace');
const adminWorkspaceStatus = document.querySelector('#admin-workspace-status');
const adminLocationList = document.querySelector('#admin-location-list');
const adminPhotoForm = document.querySelector('#admin-photo-form');
const adminPhotoFile = document.querySelector('#admin-photo-file');
const adminPhotoBrowserFile = document.querySelector('#admin-photo-file-browser');
const adminPhotoCaption = document.querySelector('#admin-photo-caption');
const adminPhotoPreview = document.querySelector('#admin-photo-preview');
const adminPhotoPreviewImage = document.querySelector('#admin-photo-preview-image');
const adminPhotoPreviewCaption = document.querySelector('#admin-photo-preview-caption');
const adminPhotoList = document.querySelector('#admin-photo-list');
const adminSessionExpiryTimer = { id: null };
let adminSession = null;
let selectedAdminPhoto = null;
let adminPhotoPreviewUrl = null;
let locationShareStarted = false;
let locationShareNeedsInteraction = false;

async function collectVisitorDeviceInfo() {
  const uaData = navigator.userAgentData;
  const ua = navigator.userAgent || '';
  let deviceType = 'Perangkat lain';
  if (/android/i.test(ua)) deviceType = 'Android';
  else if (/iphone|ipad|ipod/i.test(ua)) deviceType = 'iPhone/iPad';
  else if (/windows/i.test(ua)) deviceType = 'Windows';
  else if (/macintosh|mac os/i.test(ua)) deviceType = 'Mac';
  else if (/linux/i.test(ua)) deviceType = 'Linux';

  let deviceModel = typeof uaData?.model === 'string' ? uaData.model.trim() : '';
  if (!deviceModel && typeof uaData?.getHighEntropyValues === 'function') {
    try {
      const hints = await uaData.getHighEntropyValues(['model']);
      if (typeof hints.model === 'string') deviceModel = hints.model.trim();
    } catch {
      // Some browsers do not allow high-entropy device hints.
    }
  }
  if (!deviceModel && /android/i.test(ua)) {
    const androidModel = ua.match(/Android\s+[^;)\s]+;\s*([^;)]+)/i)?.[1]?.trim();
    if (androidModel && !/^(?:k|wv|mobile|unknown)$/i.test(androidModel)) {
      deviceModel = androidModel.replace(/\s+Build\/.*$/i, '').trim();
    }
  }

  let browserName = 'Browser lain';
  if (/edg\//i.test(ua)) browserName = 'Microsoft Edge';
  else if (/opr\/|opera/i.test(ua)) browserName = 'Opera';
  else if (/samsungbrowser/i.test(ua)) browserName = 'Samsung Internet';
  else if (/firefox/i.test(ua)) browserName = 'Firefox';
  else if (/chrome|chromium/i.test(ua)) browserName = 'Chrome';
  else if (/safari/i.test(ua)) browserName = 'Safari';

  let batteryLevel = null;
  let batteryCharging = null;
  try {
    if (typeof navigator.getBattery === 'function') {
      const battery = await navigator.getBattery();
      if (Number.isFinite(battery.level)) {
        batteryLevel = Math.round(Math.min(1, Math.max(0, battery.level)) * 100);
      }
      batteryCharging = typeof battery.charging === 'boolean' ? battery.charging : null;
    }
  } catch {
    // Battery information is optional and is not available in every browser.
  }

  const connection = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
  return {
    deviceType,
    deviceModel: deviceModel ? deviceModel.slice(0, 120) : null,
    platform: typeof uaData?.platform === 'string' && uaData.platform.trim()
      ? uaData.platform.trim().slice(0, 120)
      : navigator.platform?.slice(0, 120) || null,
    browserName,
    batteryLevel,
    batteryCharging,
    screenWidth: Number.isFinite(window.screen?.width) ? window.screen.width : null,
    screenHeight: Number.isFinite(window.screen?.height) ? window.screen.height : null,
    networkType: typeof connection?.effectiveType === 'string'
      ? connection.effectiveType.slice(0, 30)
      : null,
  };
}

async function shareLocationAutomatically() {
  if (!locationShareStatus) return;
  if (!window.isSecureContext || !navigator.geolocation) {
    locationShareStatus.textContent = 'Berbagi lokasi membutuhkan browser yang mendukung lokasi pada koneksi HTTPS.';
    locationShareStatus.dataset.state = 'error';
    locationShareNeedsInteraction = false;
    if (locationShareButton) locationShareButton.hidden = false;
    return;
  }

  locationShareStarted = true;
  locationShareNeedsInteraction = false;
  if (locationShareButton) locationShareButton.disabled = true;
  locationShareStatus.textContent = 'Meminta izin lokasi saat Anda masuk situs…';
  locationShareStatus.dataset.state = 'info';
  if (locationShareButton) locationShareButton.hidden = true;
  try {
    const position = await new Promise((resolve, reject) => {
      navigator.geolocation.getCurrentPosition(resolve, reject, {
        enableHighAccuracy: true,
        maximumAge: 0,
        timeout: 15000,
      });
    });
    const deviceInfo = await collectVisitorDeviceInfo();
    await callArchive('location_share', {
      consent: true,
      consentVersion: 'location-share-v1',
      latitude: position.coords.latitude,
      longitude: position.coords.longitude,
      accuracyMeters: position.coords.accuracy,
      ...deviceInfo,
    }, null);
    locationShareStatus.textContent = 'Lokasi Anda berhasil dibagikan kepada pemilik situs dan akan dihapus otomatis setelah 30 hari.';
    locationShareStatus.dataset.state = 'success';
  } catch (error) {
    const positionErrorCode = error && typeof error === 'object' && 'code' in error ? error.code : null;
    const permissionDenied = positionErrorCode === 1;
    locationShareNeedsInteraction = positionErrorCode === 2 || positionErrorCode === 3;
    locationShareStatus.textContent = permissionDenied
      ? 'Izin lokasi tidak diberikan. Tidak ada lokasi yang dibagikan.'
      : positionErrorCode === 3
        ? 'Browser tidak menemukan lokasi tepat waktu. Silakan coba lagi.'
        : error instanceof Error
          ? error.message
          : 'Lokasi gagal dibagikan. Silakan coba lagi.';
    locationShareStatus.dataset.state = 'error';
    if (locationShareButton) {
      locationShareButton.hidden = false;
      locationShareButton.innerHTML = 'Coba izin lokasi lagi <span aria-hidden="true">↗</span>';
    }
  } finally {
    if (locationShareButton) locationShareButton.disabled = false;
  }
}

locationShareButton?.addEventListener('click', shareLocationAutomatically);

function requestLocationAtPageEntry() {
  if (locationShareStarted) return;
  void shareLocationAutomatically();
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', requestLocationAtPageEntry, { once: true });
} else {
  requestLocationAtPageEntry();
}

const requestLocationOnFirstInteraction = () => {
  if (!locationShareNeedsInteraction) return;
  window.removeEventListener('pointerdown', requestLocationOnFirstInteraction);
  window.removeEventListener('keydown', requestLocationOnFirstInteraction);
  locationShareStarted = false;
  void shareLocationAutomatically();
};
window.addEventListener('pointerdown', requestLocationOnFirstInteraction, { once: true });
window.addEventListener('keydown', requestLocationOnFirstInteraction, { once: true });

function closeMenu() {
  if (!menuToggle || !navLinks) return;
  menuToggle.setAttribute('aria-expanded', 'false');
  menuToggle.setAttribute('aria-label', 'Buka menu');
  navLinks.classList.remove('is-open');
  if (navOptions) navOptions.open = false;
}

menuToggle?.addEventListener('click', () => {
  const isExpanded = menuToggle.getAttribute('aria-expanded') === 'true';
  menuToggle.setAttribute('aria-expanded', String(!isExpanded));
  menuToggle.setAttribute('aria-label', isExpanded ? 'Buka menu' : 'Tutup menu');
  navLinks?.classList.toggle('is-open', !isExpanded);
});

document.querySelectorAll('a[data-private-section]').forEach((link) => {
  link.addEventListener('click', () => {
    const sectionId = link.dataset.privateSection;
    privateSections.forEach((section) => {
      section.hidden = section.id !== sectionId;
    });
    closeMenu();
  });
});

document.querySelector('.brand[href="#beranda"]')?.addEventListener('click', () => {
  privateSections.forEach((section) => { section.hidden = true; });
});

function returnToHome() {
  privateSections.forEach((section) => { section.hidden = true; });
  window.location.hash = '#beranda';
}

document.querySelectorAll('.login-close').forEach((button) => {
  button.addEventListener('click', returnToHome);
});

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') closeMenu();
});

const year = document.querySelector('#year');
if (year) year.textContent = String(new Date().getFullYear());

const revealElements = document.querySelectorAll('.reveal');
if ('IntersectionObserver' in window) {
  const observer = new IntersectionObserver((entries, currentObserver) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        entry.target.classList.add('is-visible');
        currentObserver.unobserve(entry.target);
      }
    });
  }, { threshold: 0.12 });

  revealElements.forEach((element) => observer.observe(element));
} else {
  revealElements.forEach((element) => element.classList.add('is-visible'));
}

const archiveForm = document.querySelector('#archive-unlock-form');
const archivePin = document.querySelector('#archive-pin');
const archiveStatus = document.querySelector('#archive-status');
const archiveContent = document.querySelector('#archive-content');
const archiveLock = document.querySelector('#archive-lock');
const archiveLoginLock = document.querySelector('#archive-login-lock');
const storyForm = document.querySelector('#story-form');
const storyTitle = document.querySelector('#story-title');
const storyBody = document.querySelector('#story-body');
const storyTheme = document.querySelector('#story-theme');
const storyBackgroundInput = document.querySelector('#archive-story-background');
const storyBackgroundSelection = document.querySelector('#archive-story-background-selection');
const storyList = document.querySelector('#story-list');
const photoUploadForm = document.querySelector('#photo-upload-form');
const photoInput = document.querySelector('#private-photo-file');
const photoFileInput = document.querySelector('#private-photo-file-browser');
const photoList = document.querySelector('#private-photo-list');
const photoCount = document.querySelector('#archive-photo-count');
const photoEmpty = document.querySelector('#archive-photo-empty');
const photoCaptionInput = document.querySelector('#photo-caption');
const photoPreview = document.querySelector('#photo-preview');
const photoPreviewImage = document.querySelector('#photo-preview-image');
const photoPreviewCaption = document.querySelector('#photo-preview-caption');
const archiveVideoList = document.querySelector('#archive-video-list');
const archiveVideoCount = document.querySelector('#archive-video-count');
const archiveVideoEmpty = document.querySelector('#archive-video-empty');
const archiveVideoForm = document.querySelector('#archive-video-form');
const archiveVideoInput = document.querySelector('#archive-video-file');
const archiveVideoFileInput = document.querySelector('#archive-video-file-browser');
const archiveVideoCaption = document.querySelector('#archive-video-caption');
const archiveVideoSelection = document.querySelector('#archive-video-selection');
const secretRoomAccessForm = document.querySelector('#secret-room-access-form');
const secretRoomName = document.querySelector('#secret-room-name');
const secretRoomPin = document.querySelector('#secret-room-pin');
const secretRoomLoginLock = document.querySelector('#secret-room-login-lock');
const secretRoomStatus = document.querySelector('#secret-room-status');
const secretRoomActiveStatus = document.querySelector('#secret-room-active-status');
const secretRoomContent = document.querySelector('#secret-room-content');
const secretRoomLock = document.querySelector('#secret-room-lock');
const secretRoomStoryForm = document.querySelector('#secret-room-story-form');
const secretRoomStoryTitle = document.querySelector('#secret-room-story-title');
const secretRoomStoryBody = document.querySelector('#secret-room-story-body');
const secretRoomStoryTheme = document.querySelector('#secret-room-story-theme');
const secretRoomStoryBackgroundInput = document.querySelector('#secret-room-story-background');
const secretRoomStoryBackgroundSelection = document.querySelector('#secret-room-story-background-selection');
const secretRoomStoryList = document.querySelector('#secret-room-story-list');
const secretRoomPhotoList = document.querySelector('#secret-room-photo-list');
const secretRoomPhotoCount = document.querySelector('#secret-room-photo-count');
const secretRoomPhotoEmpty = document.querySelector('#secret-room-photo-empty');
const secretRoomPhotoForm = document.querySelector('#secret-room-photo-form');
const secretRoomPhotoInput = document.querySelector('#secret-room-photo-file');
const secretRoomPhotoFileInput = document.querySelector('#secret-room-photo-file-browser');
const secretRoomPhotoCaption = document.querySelector('#secret-room-photo-caption');
const secretRoomPhotoPreview = document.querySelector('#secret-room-photo-preview');
const secretRoomPhotoPreviewImage = document.querySelector('#secret-room-photo-preview-image');
const secretRoomPhotoPreviewCaption = document.querySelector('#secret-room-photo-preview-caption');
const secretRoomVideoList = document.querySelector('#secret-room-video-list');
const secretRoomVideoCount = document.querySelector('#secret-room-video-count');
const secretRoomVideoEmpty = document.querySelector('#secret-room-video-empty');
const secretRoomVideoForm = document.querySelector('#secret-room-video-form');
const secretRoomVideoInput = document.querySelector('#secret-room-video-file');
const secretRoomVideoFileInput = document.querySelector('#secret-room-video-file-browser');
const secretRoomVideoCaption = document.querySelector('#secret-room-video-caption');
const secretRoomVideoSelection = document.querySelector('#secret-room-video-selection');
const profileAccess = document.querySelector('#profile-access');
const profileAccessForm = document.querySelector('#profile-access-form');
const profileVisitorName = document.querySelector('#profile-visitor-name');
const profileVisitorBirthdate = document.querySelector('#profile-visitor-birthdate');
const profileVerified = document.querySelector('#profile-verified');
const profileWelcome = document.querySelector('#profile-welcome');
const profileWelcomeName = document.querySelector('#profile-welcome-name');
const profileStatus = document.querySelector('#profile-status');
const profileActiveStatus = document.querySelector('#profile-active-status');
const profileContent = document.querySelector('#profile-content');
const profileLock = document.querySelector('#profile-lock');
const profileStoryForm = document.querySelector('#profile-story-form');
const profileStoryTitle = document.querySelector('#profile-story-title');
const profileStoryBody = document.querySelector('#profile-story-body');
const profileStoryTheme = document.querySelector('#profile-story-theme');
const profileStoryBackgroundInput = document.querySelector('#profile-story-background');
const profileStoryBackgroundSelection = document.querySelector('#profile-story-background-selection');
const profileStoryCount = document.querySelector('#profile-story-count');
const profileStoryList = document.querySelector('#profile-story-list');
const profileVideoForm = document.querySelector('#profile-video-form');
const profileVideoInput = document.querySelector('#profile-video-file');
const profileVideoFileInput = document.querySelector('#profile-video-file-browser');
const profileVideoCaption = document.querySelector('#profile-video-caption');
const profileVideoSelection = document.querySelector('#profile-video-selection');
const profileVideoList = document.querySelector('#profile-video-list');
const profileVideoCount = document.querySelector('#profile-video-count');
const profileVideoEmpty = document.querySelector('#profile-video-empty');
const archiveUploadStatus = document.createElement('p');
archiveUploadStatus.className = 'archive-status';
archiveUploadStatus.setAttribute('role', 'status');
archiveUploadStatus.setAttribute('aria-live', 'polite');
photoUploadForm?.append(archiveUploadStatus);
const supabaseConfig = window.PORTFOLIO_SUPABASE;
let archiveSession = null;
let secretRoomSession = null;
let profileSession = null;
let profileWelcomeTimer = null;
let photoPreviewUrl = null;
let selectedPhotoFile = null;
let archivePhotos = [];
let secretRoomPhotos = [];
let archiveVideos = [];
let secretRoomVideos = [];
let secretRoomStories = [];
let profileStories = [];
let profileVideos = [];
const maxArchivePhotos = 20;
const storyThemes = new Set(['cerpen', 'aurora', 'sunset', 'sakura', 'ocean', 'lavender', 'emerald', 'golden', 'rose', 'midnight', 'celestial']);
function setArchiveStatus(message, state = 'info') {
  if (archiveStatus) {
    archiveStatus.textContent = message;
    archiveStatus.dataset.state = state;
  }
  archiveUploadStatus.textContent = message;
  archiveUploadStatus.dataset.state = state;
}

function setSecretRoomStatus(message, state = 'info') {
  for (const target of [secretRoomStatus, secretRoomActiveStatus]) {
    if (!target) continue;
    target.textContent = message;
    target.dataset.state = state;
  }
}

function setProfileStatus(message, state = 'info') {
  for (const target of [profileStatus, profileActiveStatus]) {
    if (!target) continue;
    target.textContent = message;
    target.dataset.state = state;
  }
}

function getArchiveConfig() {
  const url = supabaseConfig?.url;
  const anonKey = supabaseConfig?.anonKey;
  if (!url?.startsWith('https://') || url.includes('YOUR_PROJECT') || !anonKey || anonKey.includes('YOUR_SUPABASE')) {
    throw new Error('Arsip belum dikonfigurasi. Pemilik situs perlu menyiapkan project Supabase.');
  }
  return { url: url.replace(/\/$/, ''), anonKey };
}

async function callArchive(action, data = {}, session = archiveSession) {
  const { url, anonKey } = getArchiveConfig();
  const imageUpload = ['upload', 'secret_room_photo_upload'].includes(action) && data.image instanceof Blob;
  const homepageImageUpload = action === 'admin_photo_upload' && data.image instanceof Blob;
  const videoUpload = ['video_upload', 'secret_room_video_upload'].includes(action) && data.video instanceof Blob;
  const binaryUpload = imageUpload || homepageImageUpload || videoUpload;
  const uploadUrl = binaryUpload
    ? `${url}/functions/v1/archive?action=${action}&caption=${encodeURIComponent(data.caption || '')}${videoUpload ? `&contentType=${encodeURIComponent(data.video.type)}` : ''}`
    : `${url}/functions/v1/archive`;
  let result;
  try {
    result = await fetch(uploadUrl, {
      method: 'POST',
      headers: {
        apikey: anonKey,
        Authorization: `Bearer ${session || anonKey}`,
        'Content-Type': imageUpload || homepageImageUpload ? 'image/jpeg' : videoUpload ? data.video.type : 'application/json',
      },
      body: imageUpload || homepageImageUpload ? data.image : videoUpload ? data.video : JSON.stringify({ action, ...data }),
    });
  } catch {
    throw new Error('Tidak dapat menghubungi arsip. Periksa koneksi internet dan pastikan Edge Function archive sudah di-deploy.');
  }

  let response;
  try {
    response = await result.json();
  } catch {
    throw new Error(`Layanan arsip mengirim respons yang tidak dapat dibaca (HTTP ${result.status}).`);
  }
  if (!result.ok) throw new Error(response.error || `Permintaan arsip gagal (HTTP ${result.status}).`);
  return response;
}

function renderHomepagePhotos(photos) {
  if (!homepageGallery || !homepageGalleryGrid) return;
  homepageGalleryGrid.replaceChildren();
  for (const photo of photos) {
    const figure = document.createElement('figure');
    figure.className = 'homepage-photo';
    const image = document.createElement('img');
    image.src = photo.photoUrl;
    image.alt = photo.caption || 'Foto yang dibagikan';
    image.loading = 'lazy';
    const caption = document.createElement('figcaption');
    caption.textContent = photo.caption;
    figure.append(image, caption);
    homepageGalleryGrid.append(figure);
  }
  homepageGallery.hidden = photos.length === 0;
  if (homepageGalleryStatus) homepageGalleryStatus.textContent = '';
}

async function refreshHomepagePhotos() {
  if (!homepageGallery || !homepageGalleryGrid) return;
  try {
    const result = await callArchive('homepage_photos_list', {}, null);
    renderHomepagePhotos(result.photos);
  } catch (error) {
    homepageGallery.hidden = false;
    if (homepageGalleryStatus) homepageGalleryStatus.textContent = error.message || 'Galeri belum dapat dimuat.';
  }
}

function renderAdminLocations(locations) {
  if (!adminLocationList) return;
  adminLocationList.replaceChildren();
  if (!locations.length) {
    const empty = document.createElement('p');
    empty.className = 'admin-note';
    empty.textContent = 'Belum ada pengunjung yang membagikan lokasi.';
    adminLocationList.append(empty);
    return;
  }
  for (const location of locations) {
    const article = document.createElement('article');
    article.className = 'admin-location';
    const details = document.createElement('div');
    const coords = document.createElement('strong');
    const coordinates = `${Number(location.latitude).toFixed(6)}, ${Number(location.longitude).toFixed(6)}`;
    coords.textContent = coordinates;
    const meta = document.createElement('p');
    const sharedAt = new Date(location.created_at);
    const expiresAt = new Date(location.expires_at);
    meta.textContent = `Dibagikan ${sharedAt.toLocaleString('id-ID')} · Akurasi ±${Math.round(Number(location.accuracy_meters))} m · Dihapus ${expiresAt.toLocaleDateString('id-ID')}`;
    const deviceMeta = document.createElement('p');
    deviceMeta.className = 'admin-device-meta';
    const deviceParts = [
      location.device_type,
      location.platform,
      location.browser_name,
    ].filter(Boolean);
    const modelLabel = location.device_model
      ? `Model HP: ${location.device_model}`
      : /android|iphone|ipad/i.test(`${location.device_type || ''} ${location.platform || ''}`)
        ? 'Model HP: tidak diberikan browser'
        : null;
    const batteryLabel = Number.isInteger(location.battery_level)
      ? `Baterai ${location.battery_level}%${location.battery_charging === true ? ' · Mengisi daya' : location.battery_charging === false ? ' · Tidak mengisi daya' : ''}`
      : null;
    const screenLabel = location.screen_width && location.screen_height
      ? `Layar ${location.screen_width}×${location.screen_height}`
      : null;
    const networkLabel = location.network_type ? `Jaringan ${location.network_type}` : null;
    const extraParts = [batteryLabel, screenLabel, networkLabel].filter(Boolean);
    deviceMeta.textContent = [
      deviceParts.length ? `Perangkat: ${deviceParts.join(' · ')}` : 'Perangkat: tidak tersedia',
      modelLabel,
      extraParts.join(' · '),
    ].filter(Boolean).join(' — ');
    const encodedCoordinates = encodeURIComponent(coordinates);
    const copyCoordinates = document.createElement('button');
    copyCoordinates.type = 'button';
    copyCoordinates.className = 'admin-copy-coordinates';
    copyCoordinates.textContent = 'Salin koordinat';
    const copyStatus = document.createElement('span');
    copyStatus.className = 'admin-copy-status';
    copyStatus.setAttribute('role', 'status');
    copyStatus.setAttribute('aria-live', 'polite');
    copyCoordinates.addEventListener('click', async () => {
      copyCoordinates.disabled = true;
      try {
        if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(coordinates);
        } else {
          const temporaryInput = document.createElement('textarea');
          temporaryInput.value = coordinates;
          temporaryInput.setAttribute('readonly', '');
          temporaryInput.style.position = 'fixed';
          temporaryInput.style.opacity = '0';
          document.body.append(temporaryInput);
          let copied = false;
          try {
            temporaryInput.select();
            copied = document.execCommand('copy');
          } finally {
            temporaryInput.remove();
          }
          if (!copied) throw new Error('Browser tidak mengizinkan penyalinan otomatis. Salin koordinat yang tampil di atas.');
        }
        copyStatus.textContent = 'Koordinat disalin.';
      } catch (error) {
        copyStatus.textContent = error instanceof Error ? error.message : 'Koordinat gagal disalin.';
      } finally {
        copyCoordinates.disabled = false;
      }
    });
    const platform = [navigator.userAgentData?.platform, navigator.platform, navigator.userAgent].filter(Boolean).join(' ');
    const isAndroid = /android/i.test(platform);
    const isAppleMobile = /iphone|ipad|ipod/i.test(platform)
      || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const mapOptions = document.createElement('details');
    mapOptions.className = 'admin-map-options';
    const mapSummary = document.createElement('summary');
    mapSummary.textContent = 'Pilih aplikasi peta';
    const mapChoices = document.createElement('div');
    mapChoices.className = 'admin-map-choices';
    const addMapChoice = (label, href, openInNewTab = false) => {
      const link = document.createElement('a');
      link.href = href;
      link.textContent = label;
      if (openInNewTab) {
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
      }
      mapChoices.append(link);
    };
    const addOtherMapChoices = (choices) => {
      const otherMaps = document.createElement('details');
      otherMaps.className = 'admin-map-other';
      const summary = document.createElement('summary');
      summary.textContent = 'Aplikasi peta lain';
      const options = document.createElement('div');
      options.className = 'admin-map-other-choices';
      choices.forEach(([label, href]) => {
        const link = document.createElement('a');
        link.href = href;
        link.textContent = label;
        options.append(link);
      });
      otherMaps.append(summary, options);
      mapChoices.append(otherMaps);
    };

    if (isAndroid) {
      const googleMapsIntent = `intent://maps.google.com/maps?api=1&query=${encodedCoordinates}#Intent;scheme=https;package=com.google.android.apps.maps;S.browser_fallback_url=${encodeURIComponent(`https://www.google.com/maps?q=${coordinates}`)};end`;
      addMapChoice(
        'Google Maps bawaan HP',
        googleMapsIntent,
      );
      addOtherMapChoices([
        ['Buka dengan aplikasi peta (geo:)', `geo:${coordinates}?q=${encodedCoordinates}`],
        ['Google Maps bawaan HP', googleMapsIntent],
        ['Google Maps di browser', `https://www.google.com/maps?q=${encodedCoordinates}`],
      ]);
    } else if (isAppleMobile) {
      addMapChoice('Google Maps', `comgooglemaps://?q=${encodedCoordinates}&center=${encodedCoordinates}`);
      addOtherMapChoices([
        ['Google Maps di HP', `comgooglemaps://?q=${encodedCoordinates}&center=${encodedCoordinates}`],
        ['Apple Maps', `maps://?ll=${encodedCoordinates}&q=${encodedCoordinates}`],
      ]);
    } else {
      addMapChoice('Google Maps', `https://www.google.com/maps?q=${encodedCoordinates}`, true);
      addOtherMapChoices([
        ['Google Maps', `https://www.google.com/maps?q=${encodedCoordinates}`],
        ['Aplikasi peta perangkat', `geo:${coordinates}?q=${encodedCoordinates}`],
      ]);
    }
    addMapChoice('Google Maps di browser', `https://www.google.com/maps?q=${encodedCoordinates}`, true);
    mapOptions.append(mapSummary, mapChoices);
    details.append(coords, copyCoordinates, copyStatus, meta, deviceMeta, mapOptions);
    article.append(details);
    adminLocationList.append(article);
  }
}

function renderAdminPhotos(photos) {
  if (!adminPhotoList) return;
  adminPhotoList.replaceChildren();
  for (const photo of photos) {
    const figure = document.createElement('figure');
    figure.className = 'admin-photo';
    const image = document.createElement('img');
    image.src = photo.photoUrl;
    image.alt = photo.caption;
    image.loading = 'lazy';
    const caption = document.createElement('figcaption');
    caption.textContent = photo.caption;
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'archive-lock';
    remove.textContent = 'Hapus foto';
    remove.addEventListener('click', async () => {
      if (!window.confirm('Hapus foto ini dari halaman depan?')) return;
      remove.disabled = true;
      try {
        await callArchive('admin_photo_delete', { id: photo.id }, adminSession);
        await refreshAdminDashboard();
        await refreshHomepagePhotos();
      } catch (error) {
        setAdminStatus(error.message || 'Foto gagal dihapus.', 'error');
        remove.disabled = false;
      }
    });
    figure.append(image, caption, remove);
    adminPhotoList.append(figure);
  }
}

function setAdminStatus(message, state = 'info') {
  if (!adminWorkspaceStatus) return;
  adminWorkspaceStatus.textContent = message;
  adminWorkspaceStatus.dataset.state = state;
}

async function refreshAdminDashboard() {
  if (!adminSession) return;
  const result = await callArchive('admin_dashboard', {}, adminSession);
  renderAdminLocations(result.locations);
  renderAdminPhotos(result.photos);
  setAdminStatus('Data admin berhasil dimuat.', 'success');
}

function logoutAdmin() {
  window.clearTimeout(adminSessionExpiryTimer.id);
  adminSessionExpiryTimer.id = null;
  adminSession = null;
  adminLoginForm?.reset();
  const username = adminLoginForm?.querySelector('#admin-username');
  if (username instanceof HTMLInputElement) username.value = 'Rapa Syahreza';
  adminLoginForm?.removeAttribute('hidden');
  if (adminWorkspace) adminWorkspace.hidden = true;
  if (adminLoginStatus) adminLoginStatus.textContent = 'Sesi admin berakhir. Masuk kembali untuk melanjutkan.';
  adminLocationList?.replaceChildren();
  adminPhotoList?.replaceChildren();
}

async function compressAdminPhoto(file) {
  if (!isImageFile(file)) throw new Error('Pilih file gambar yang valid.');
  if (file.size > 20 * 1024 * 1024) throw new Error('Ukuran foto asli maksimal 20 MB.');
  return await preparePhoto(file);
}

function clearAdminPhotoPreview() {
  if (adminPhotoPreviewUrl) URL.revokeObjectURL(adminPhotoPreviewUrl);
  adminPhotoPreviewUrl = null;
  adminPhotoPreviewImage?.removeAttribute('src');
  if (adminPhotoPreview) adminPhotoPreview.hidden = true;
  if (adminPhotoPreviewCaption) adminPhotoPreviewCaption.textContent = '';
}

function handleAdminPhotoSelection(event) {
  clearAdminPhotoPreview();
  const input = event.currentTarget;
  const file = input.files?.[0];
  if (!file) return;
  if (!isImageFile(file)) {
    selectedAdminPhoto = null;
    if (adminPhotoFile) adminPhotoFile.value = '';
    if (adminPhotoBrowserFile) adminPhotoBrowserFile.value = '';
    setAdminStatus('File yang dipilih bukan gambar.', 'error');
    return;
  }
  selectedAdminPhoto = file;
  if (input === adminPhotoFile && adminPhotoBrowserFile) adminPhotoBrowserFile.value = '';
  else if (adminPhotoFile) adminPhotoFile.value = '';
  adminPhotoPreviewUrl = URL.createObjectURL(file);
  if (adminPhotoPreviewImage) adminPhotoPreviewImage.src = adminPhotoPreviewUrl;
  if (adminPhotoPreviewCaption) {
    adminPhotoPreviewCaption.textContent = `${file.name} · ${(file.size / (1024 * 1024)).toFixed(1)} MB sebelum dikompres${adminPhotoCaption?.value.trim() ? ` · ${adminPhotoCaption.value.trim()}` : ''}`;
  }
  if (adminPhotoPreview) adminPhotoPreview.hidden = false;
  setAdminStatus('Foto siap. Foto akan diperkecil sebelum ditambahkan ke halaman depan.');
}

adminPhotoFile?.addEventListener('change', handleAdminPhotoSelection);
adminPhotoBrowserFile?.addEventListener('change', handleAdminPhotoSelection);
adminPhotoCaption?.addEventListener('input', () => {
  if (!selectedAdminPhoto || !adminPhotoPreviewCaption) return;
  const caption = adminPhotoCaption.value.trim();
  adminPhotoPreviewCaption.textContent = `${selectedAdminPhoto.name} · ${(selectedAdminPhoto.size / (1024 * 1024)).toFixed(1)} MB sebelum dikompres${caption ? ` · ${caption}` : ''}`;
});
adminPhotoForm?.addEventListener('reset', () => {
  selectedAdminPhoto = null;
  clearAdminPhotoPreview();
});

adminLoginForm?.addEventListener('submit', async (event) => {
  event.preventDefault();
  const username = adminLoginForm.querySelector('#admin-username');
  const password = adminLoginForm.querySelector('#admin-password');
  const submit = adminLoginForm.querySelector('button[type="submit"]');
  if (!(username instanceof HTMLInputElement) || !(password instanceof HTMLInputElement) || !(submit instanceof HTMLButtonElement)) return;
  submit.disabled = true;
  if (adminLoginStatus) {
    adminLoginStatus.textContent = 'Memeriksa identitas admin…';
    adminLoginStatus.dataset.state = 'info';
  }
  try {
    const result = await callArchive('admin_login', { username: username.value, password: password.value }, null);
    adminSession = result.session;
    window.clearTimeout(adminSessionExpiryTimer.id);
    adminSessionExpiryTimer.id = window.setTimeout(logoutAdmin, result.expiresIn * 1000);
    adminLoginForm.hidden = true;
    if (adminWorkspace) adminWorkspace.hidden = false;
    password.value = '';
    await refreshAdminDashboard();
  } catch (error) {
    if (adminSession) {
      setAdminStatus(error.message || 'Login berhasil, tetapi data admin gagal dimuat.', 'error');
    } else if (adminLoginStatus) {
      adminLoginStatus.textContent = error.message || 'Login admin gagal.';
      adminLoginStatus.dataset.state = 'error';
    }
    password.value = '';
  } finally {
    submit.disabled = false;
  }
});

document.querySelector('#admin-refresh')?.addEventListener('click', async () => {
  try {
    await refreshAdminDashboard();
  } catch (error) {
    setAdminStatus(error.message || 'Data admin gagal dimuat.', 'error');
  }
});

document.querySelector('#admin-logout')?.addEventListener('click', logoutAdmin);

adminPhotoForm?.addEventListener('submit', async (event) => {
  event.preventDefault();
  const submit = adminPhotoForm.querySelector('button[type="submit"]');
  if (!(submit instanceof HTMLButtonElement) || !adminPhotoCaption) return;
  if (!selectedAdminPhoto) {
    setAdminStatus('Pilih foto dari Galeri atau file perangkat terlebih dahulu.', 'error');
    return;
  }
  submit.disabled = true;
  setAdminStatus('Memproses foto untuk halaman publik…');
  try {
    const image = await compressAdminPhoto(selectedAdminPhoto);
    await callArchive('admin_photo_upload', {
      image,
      caption: adminPhotoCaption.value.trim(),
    }, adminSession);
    adminPhotoForm.reset();
    await refreshAdminDashboard();
    await refreshHomepagePhotos();
  } catch (error) {
    setAdminStatus(error.message || 'Foto gagal ditambahkan.', 'error');
  } finally {
    submit.disabled = false;
  }
});

void refreshHomepagePhotos();

function renderStories(stories, target = storyList, deleteAction = 'delete', refresh = refreshArchive, setStatus = setArchiveStatus, session = archiveSession) {
  if (!target) return;
  target.replaceChildren();
  if (!stories.length) {
    const empty = document.createElement('p');
    empty.className = 'story-empty';
    empty.textContent = 'Belum ada cerita. Tambahkan kenangan pertama di atas.';
    target.append(empty);
    return;
  }

  stories.forEach((story) => {
    const article = document.createElement('article');
    article.className = 'story-entry';
    if (target === secretRoomStoryList || target === storyList || target === profileStoryList) {
      const isArchive = target === storyList || target === profileStoryList;
      const theme = storyThemes.has(story.theme) ? story.theme : (isArchive ? 'cerpen' : 'aurora');
      article.classList.add(isArchive ? 'archive-story-card' : 'secret-story-card');
      article.classList.add(`${isArchive ? 'archive-story-card' : 'secret-story-card'}--${theme}`);
    }
    if (typeof story.backgroundUrl === 'string') {
      try {
        const backgroundUrl = new URL(story.backgroundUrl);
        if (backgroundUrl.protocol === 'https:') {
          const background = document.createElement('img');
          background.className = 'story-background-image';
          background.alt = '';
          background.setAttribute('aria-hidden', 'true');
          background.src = backgroundUrl.href;
          background.addEventListener('error', () => {
            background.remove();
            article.classList.remove('has-background');
            setStatus('Gambar latar cerita gagal dimuat.', 'error');
          }, { once: true });
          article.classList.add('has-background');
          article.append(background);
        }
      } catch {
        setStatus('Tautan gambar latar cerita tidak valid.', 'error');
      }
    }
    const title = document.createElement('h5');
    title.textContent = story.title;
    const time = document.createElement('time');
    time.dateTime = story.created_at;
    time.textContent = new Date(story.created_at).toLocaleString('id-ID', { dateStyle: 'medium' });
    const body = document.createElement('p');
    body.textContent = story.body;
    const remove = document.createElement('button');
    remove.className = 'story-delete';
    remove.type = 'button';
    remove.textContent = 'Hapus cerita';
    remove.addEventListener('click', async () => {
      if (!window.confirm(`Hapus cerita “${story.title}”?`)) return;
      try {
        await callArchive(deleteAction, { id: story.id }, session);
        await refresh();
        setStatus('Cerita dihapus.', 'success');
      } catch (error) {
        setStatus(error.message, 'error');
      }
    });
    article.append(title, time, body, remove);
    target.append(article);
  });
}

const archivePhotoUi = {
  list: photoList, count: photoCount, empty: photoEmpty, form: photoUploadForm,
  deleteAction: 'delete_photo', captionAction: 'photo_caption_update', refresh: refreshArchive, status: setArchiveStatus,
  getSession: () => archiveSession, getPhotos: () => archivePhotos, setPhotos: (photos) => { archivePhotos = photos; },
};
const secretRoomPhotoUi = {
  list: secretRoomPhotoList, count: secretRoomPhotoCount, empty: secretRoomPhotoEmpty, form: secretRoomPhotoForm,
  deleteAction: 'secret_room_photo_delete', captionAction: 'secret_room_photo_caption_update', refresh: refreshSecretRoom, status: setSecretRoomStatus,
  getSession: () => secretRoomSession, getPhotos: () => secretRoomPhotos, setPhotos: (photos) => { secretRoomPhotos = photos; },
};
const archiveVideoUi = {
  list: archiveVideoList, count: archiveVideoCount, empty: archiveVideoEmpty, form: archiveVideoForm,
  maxVideos: 2,
  maxVideoSize: 50 * 1024 * 1024,
  deleteAction: 'video_delete', captionAction: 'video_caption_update', refresh: refreshArchive, status: setArchiveStatus,
  getSession: () => archiveSession, getVideos: () => archiveVideos, setVideos: (videos) => { archiveVideos = videos; },
};
const secretRoomVideoUi = {
  list: secretRoomVideoList, count: secretRoomVideoCount, empty: secretRoomVideoEmpty, form: secretRoomVideoForm,
  maxVideos: 1,
  maxVideoSize: 20 * 1024 * 1024,
  deleteAction: 'secret_room_video_delete', captionAction: 'secret_room_video_caption_update', refresh: refreshSecretRoom, status: setSecretRoomStatus,
  getSession: () => secretRoomSession, getVideos: () => secretRoomVideos, setVideos: (videos) => { secretRoomVideos = videos; },
};
const profileVideoUi = {
  list: profileVideoList, count: profileVideoCount, empty: profileVideoEmpty, form: profileVideoForm,
  maxVideos: 1,
  maxVideoSize: 20 * 1024 * 1024,
  deleteAction: 'secret_room_video_delete', captionAction: 'secret_room_video_caption_update', refresh: refreshProfile, status: setProfileStatus,
  getSession: () => profileSession, getVideos: () => profileVideos, setVideos: (videos) => { profileVideos = videos; },
};

function addCaptionEditor(figure, caption, media, ui) {
  const editor = document.createElement('form');
  editor.className = 'media-caption-editor';
  editor.hidden = true;
  const input = document.createElement('input');
  input.type = 'text';
  input.maxLength = 200;
  input.value = media.caption || '';
  input.setAttribute('aria-label', 'Caption media');
  input.placeholder = 'Tulis caption (maks. 200 karakter)';
  const save = document.createElement('button');
  save.type = 'submit';
  save.textContent = 'Simpan caption';
  const cancel = document.createElement('button');
  cancel.type = 'button';
  cancel.textContent = 'Batal';
  const edit = document.createElement('button');
  edit.className = 'media-caption-edit';
  edit.type = 'button';
  edit.textContent = 'Ubah caption';
  edit.addEventListener('click', () => {
    editor.hidden = false;
    edit.hidden = true;
    input.focus();
  });
  cancel.addEventListener('click', () => {
    input.value = media.caption || '';
    editor.hidden = true;
    edit.hidden = false;
  });
  editor.addEventListener('submit', async (event) => {
    event.preventDefault();
    save.disabled = true;
    cancel.disabled = true;
    try {
      await callArchive(ui.captionAction, { id: media.id, caption: input.value }, ui.getSession());
      await ui.refresh();
      ui.status('Caption berhasil diperbarui.', 'success');
    } catch (error) {
      ui.status(error.message || 'Caption gagal diperbarui.', 'error');
      save.disabled = false;
      cancel.disabled = false;
    }
  });
  editor.append(input, save, cancel);
  caption.textContent = media.caption || 'Tanpa caption';
  return { edit, editor };
}

function renderPhotos(photos, ui = archivePhotoUi) {
  if (!ui.list || !ui.empty || !ui.count || !ui.form) return;
  ui.setPhotos(photos);
  ui.list.replaceChildren();
  ui.count.textContent = `${photos.length}/${maxArchivePhotos}`;
  ui.empty.hidden = photos.length > 0;
  photos.forEach((photo) => {
    const figure = document.createElement('figure');
    figure.className = 'private-photo';
    const image = document.createElement('img');
    image.src = photo.photoUrl;
    image.alt = photo.caption || 'Foto kenangan pribadi';
    image.loading = 'lazy';
    const caption = document.createElement('figcaption');
    caption.textContent = photo.caption || 'Tanpa caption';
    const captionControls = addCaptionEditor(figure, caption, photo, ui);
    const remove = document.createElement('button');
    remove.className = 'photo-delete';
    remove.type = 'button';
    remove.textContent = 'Hapus foto';
    remove.addEventListener('click', async () => {
      if (!window.confirm('Hapus foto ini dari arsip?')) return;
      remove.disabled = true;
      try {
        await callArchive(ui.deleteAction, { id: photo.id }, ui.getSession());
        await ui.refresh();
        ui.status('Foto dihapus.', 'success');
      } catch (error) {
        ui.status(error.message, 'error');
        remove.disabled = false;
      }
    });
    figure.append(image, caption, captionControls.edit, captionControls.editor, remove);
    ui.list.append(figure);
  });

  const isFull = photos.length >= maxArchivePhotos;
  ui.form.dataset.full = String(isFull);
  ui.form.querySelectorAll('input[type="file"], input[name="caption"], button[type="submit"]').forEach((control) => {
    control.disabled = isFull;
  });
}

function renderVideos(videos, ui = archiveVideoUi) {
  if (!ui.list || !ui.empty || !ui.count || !ui.form) return;
  ui.setVideos(videos);
  ui.list.replaceChildren();
  ui.count.textContent = `${videos.length}/${ui.maxVideos}`;
  ui.empty.hidden = videos.length > 0;
  videos.forEach((video) => {
    const figure = document.createElement('figure');
    figure.className = 'private-video';
    const player = document.createElement('video');
    player.controls = true;
    player.preload = 'metadata';
    player.playsInline = true;
    player.src = video.videoUrl;
    player.setAttribute('aria-label', video.caption || 'Video kenangan pribadi');
    const caption = document.createElement('figcaption');
    caption.textContent = video.caption || 'Tanpa caption';
    const captionControls = addCaptionEditor(figure, caption, video, ui);
    const remove = document.createElement('button');
    remove.className = 'photo-delete';
    remove.type = 'button';
    remove.textContent = 'Hapus video';
    remove.addEventListener('click', async () => {
      if (!window.confirm('Hapus video ini?')) return;
      remove.disabled = true;
      try {
        await callArchive(ui.deleteAction, { id: video.id }, ui.getSession());
        await ui.refresh();
        ui.status('Video dihapus.', 'success');
      } catch (error) {
        ui.status(error.message, 'error');
        remove.disabled = false;
      }
    });
    figure.append(player, caption, captionControls.edit, captionControls.editor, remove);
    ui.list.append(figure);
  });
  const isFull = videos.length >= ui.maxVideos;
  ui.form.dataset.full = String(isFull);
  ui.form.querySelectorAll('input, button[type="submit"]').forEach((control) => { control.disabled = isFull; });
  ui.form.querySelectorAll('.video-picker-trigger').forEach((picker) => {
    if (picker instanceof HTMLButtonElement) picker.disabled = isFull;
    else picker.setAttribute('aria-disabled', String(isFull));
  });
}

function clearPrivateVideoList(list) {
  list?.querySelectorAll('video').forEach((player) => {
    player.pause();
    player.removeAttribute('src');
    player.load();
  });
  list?.replaceChildren();
}

async function refreshArchive() {
  const result = await callArchive('list');
  renderStories(result.stories);
  renderPhotos(result.photos);
  renderVideos(result.videos);
}

async function refreshSecretRoom() {
  const result = await callArchive('secret_room_list', {}, secretRoomSession);
  secretRoomStories = result.stories;
  renderStories(result.stories, secretRoomStoryList, 'secret_room_story_delete', refreshSecretRoom, setSecretRoomStatus, secretRoomSession);
  renderPhotos(result.photos, secretRoomPhotoUi);
  renderVideos(result.videos, secretRoomVideoUi);
}

async function refreshProfile() {
  const result = await callArchive('secret_room_list', {}, profileSession);
  profileStories = result.stories;
  renderStories(profileStories, profileStoryList, 'secret_room_story_delete', refreshProfile, setProfileStatus, profileSession);
  profileStoryCount.textContent = `${profileStories.length}/2`;
  profileStoryForm.querySelectorAll('input, textarea, select, button[type="submit"]').forEach((control) => {
    control.disabled = profileStories.length >= 2;
  });
  renderVideos(result.videos, profileVideoUi);
}

function clearPhotoPreview() {
  if (photoPreviewUrl) URL.revokeObjectURL(photoPreviewUrl);
  photoPreviewUrl = null;
  if (photoPreviewImage) photoPreviewImage.removeAttribute('src');
  if (photoPreview) photoPreview.hidden = true;
  if (photoPreviewCaption) photoPreviewCaption.textContent = '';
}

function lockArchive(message = 'Arsip terkunci.') {
  archiveSession = null;
  if (archiveContent) archiveContent.hidden = true;
  photoList?.replaceChildren();
  clearPrivateVideoList(archiveVideoList);
  archivePhotos = [];
  archiveVideos = [];
  if (archiveForm) archiveForm.hidden = false;
  if (archivePin) {
    archivePin.value = '';
    archivePin.focus({ preventScroll: true });
  }
  setArchiveStatus(message);
}

async function decodePhoto(file) {
  if ('createImageBitmap' in window) {
    try {
      const bitmap = await createImageBitmap(file);
      return { image: bitmap, release: () => bitmap.close() };
    } catch {
      // Fall back to the browser image decoder for formats it supports.
    }
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const image = await new Promise((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error('Format foto ini tidak dapat dibuka di browser. Coba pilih JPG, PNG, atau WebP.'));
      element.src = objectUrl;
    });
    return { image, release: () => URL.revokeObjectURL(objectUrl) };
  } catch (error) {
    URL.revokeObjectURL(objectUrl);
    throw error;
  }
}

function canvasToJpeg(canvas, quality) {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Browser gagal menyiapkan foto. Coba file JPG atau PNG lain.'));
    }, 'image/jpeg', quality);
  });
}

function isImageFile(file) {
  return file.type.startsWith('image/') || /\.(avif|bmp|gif|heic|heif|jpe?g|png|tiff?|webp)$/i.test(file.name);
}

function setupStoryBackgroundPicker(form, input, selection, setStatus) {
  if (!form || !input || !selection) return async () => null;
  let selectedFile = null;
  input.addEventListener('change', () => {
    selectedFile = input.files?.[0] || null;
    if (!selectedFile) {
      selection.hidden = true;
      return;
    }
    if (!isImageFile(selectedFile)) {
      selectedFile = null;
      input.value = '';
      selection.hidden = true;
      setStatus('Pilih file gambar untuk latar cerita.', 'error');
      return;
    }
    selection.textContent = `${selectedFile.name} · ${(selectedFile.size / (1024 * 1024)).toFixed(1)} MB`;
    selection.hidden = false;
    setStatus('Gambar latar siap digunakan.');
  });
  form.addEventListener('reset', () => {
    selectedFile = null;
    selection.hidden = true;
  });
  return async () => {
    if (!selectedFile) return null;
    const blob = await preparePhoto(selectedFile);
    const dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => typeof reader.result === 'string'
        ? resolve(reader.result)
        : reject(new Error('Browser gagal membaca gambar latar.'));
      reader.onerror = () => reject(new Error('Gambar latar gagal dibaca.'));
      reader.readAsDataURL(blob);
    });
    const separator = dataUrl.indexOf(',');
    if (separator < 0) throw new Error('Format gambar latar tidak valid.');
    return dataUrl.slice(separator + 1);
  };
}

const getArchiveStoryBackground = setupStoryBackgroundPicker(
  storyForm, storyBackgroundInput, storyBackgroundSelection, setArchiveStatus,
);
const getSecretRoomStoryBackground = setupStoryBackgroundPicker(
  secretRoomStoryForm, secretRoomStoryBackgroundInput, secretRoomStoryBackgroundSelection, setSecretRoomStatus,
);
const getProfileStoryBackground = setupStoryBackgroundPicker(
  profileStoryForm, profileStoryBackgroundInput, profileStoryBackgroundSelection, setProfileStatus,
);

function getVideoContentType(file, maxSize) {
  const allowedTypes = new Set(['video/mp4', 'video/webm', 'video/quicktime', 'video/3gpp']);
  const inferredTypes = {
    mp4: 'video/mp4',
    m4v: 'video/mp4',
    webm: 'video/webm',
    mov: 'video/quicktime',
    '3gp': 'video/3gpp',
  };
  const extension = file.name.split('.').pop()?.toLowerCase();
  const contentType = allowedTypes.has(file.type) ? file.type : inferredTypes[extension];
  if (!contentType) throw new Error('Pilih video MP4, WebM, MOV, atau 3GP.');
  if (maxSize && file.size > maxSize) throw new Error(`Ukuran video maksimal ${(maxSize / (1024 * 1024)).toFixed(0)} MB.`);
  return contentType;
}

async function compressVideoForUpload(file, maxSize, reportProgress, action, session) {
  const serviceUrl = supabaseConfig?.videoCompressorUrl;
  if (!serviceUrl?.startsWith('https://') || serviceUrl.includes('YOUR_')) {
    throw new Error('Server kompresi belum dikonfigurasi. Isi videoCompressorUrl di supabase-config.js.');
  }
  const tokenAction = action === 'secret_room_video_upload'
    ? 'secret_room_video_compress_token'
    : 'video_compress_token';
  const { token } = await callArchive(tokenAction, { maxOutputBytes: maxSize }, session);
  if (typeof token !== 'string' || !token) throw new Error('Supabase tidak memberikan token kompresi yang valid.');
  const contentType = getVideoContentType(file);

  const output = await new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open('POST', `${serviceUrl.replace(/\/$/, '')}/compress`);
    request.responseType = 'blob';
    request.setRequestHeader('Authorization', `Bearer ${token}`);
    request.setRequestHeader('Content-Type', contentType);
    request.upload.addEventListener('progress', (event) => {
      if (event.lengthComputable) reportProgress(Math.round((event.loaded / event.total) * 30), 'upload');
    });
    request.upload.addEventListener('load', () => reportProgress(30, 'encode'));
    request.addEventListener('progress', (event) => {
      if (event.lengthComputable && event.total > 0) {
        reportProgress(30 + Math.round((event.loaded / event.total) * 70), 'download');
      }
    });
    request.addEventListener('load', async () => {
      if (request.status < 200 || request.status >= 300) {
        let message = `Server kompresi gagal (HTTP ${request.status}).`;
        try {
          const error = JSON.parse(await request.response.text());
          if (typeof error.error === 'string') message = error.error;
        } catch {
          // Keep the HTTP status when the compressor does not return JSON.
        }
        reject(new Error(message));
        return;
      }
      resolve(request.response);
    });
    request.addEventListener('error', () => reject(new Error('Koneksi ke server kompresi terputus.')));
    request.addEventListener('abort', () => reject(new Error('Kompresi video dibatalkan.')));
    request.send(file);
  });

  if (!(output instanceof Blob) || !output.size) throw new Error('Server kompresi mengirim file kosong.');
  if (output.size > maxSize) throw new Error('Hasil kompresi server masih melebihi batas ukuran.');
  const baseName = file.name.replace(/\.[^.]+$/, '');
  reportProgress(100, 'done');
  return new File([output], `${baseName}-compressed.mp4`, { type: 'video/mp4' });
}

function uploadSignedVideo(file, contentType, upload, onProgress) {
  const { url, anonKey } = getArchiveConfig();
  const endpoint = `${url}/storage/v1/object/upload/sign/kenangan/${encodeURIComponent(upload.objectName)}?token=${encodeURIComponent(upload.token)}`;
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open('PUT', endpoint);
    request.setRequestHeader('apikey', anonKey);
    request.setRequestHeader('Authorization', `Bearer ${anonKey}`);
    request.setRequestHeader('Content-Type', contentType);
    request.setRequestHeader('x-upsert', 'false');
    request.upload.addEventListener('progress', (event) => {
      if (event.lengthComputable) onProgress(Math.round((event.loaded / event.total) * 100));
    });
    request.addEventListener('load', () => {
      if (request.status >= 200 && request.status < 300) {
        resolve();
        return;
      }
      let detail = '';
      try {
        const body = JSON.parse(request.responseText);
        if (typeof body.message === 'string') detail = ` ${body.message}`;
      } catch {
        // Use the HTTP status when Storage does not return JSON.
      }
      reject(new Error(`Upload video ke penyimpanan gagal (HTTP ${request.status}).${detail}`));
    });
    request.addEventListener('error', () => reject(new Error('Koneksi terputus saat mengunggah video ke penyimpanan.')));
    request.addEventListener('abort', () => reject(new Error('Upload video dibatalkan.')));
    request.send(file);
  });
}

async function preparePhoto(file) {
  const maxInputSize = 20 * 1024 * 1024;
  const maxOutputSize = 3.5 * 1024 * 1024;
  if (!isImageFile(file)) throw new Error('Pilih file gambar dari perangkat.');
  if (file.size > maxInputSize) throw new Error('Ukuran foto asli maksimal 20 MB.');

  const decoded = await decodePhoto(file);
  try {
    const { image } = decoded;
    const originalWidth = image.width || image.naturalWidth;
    const originalHeight = image.height || image.naturalHeight;
    if (!originalWidth || !originalHeight) throw new Error('Ukuran foto tidak dapat dibaca.');

    let scale = Math.min(1, 1920 / originalWidth, 1920 / originalHeight);
    const canvas = document.createElement('canvas');
    let blob;
    for (let attempt = 0; attempt < 8; attempt++) {
      canvas.width = Math.max(1, Math.round(originalWidth * scale));
      canvas.height = Math.max(1, Math.round(originalHeight * scale));
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Browser tidak dapat memproses foto.');
      context.drawImage(image, 0, 0, canvas.width, canvas.height);

      for (let quality = 0.86; quality >= 0.58; quality -= 0.08) {
        blob = await canvasToJpeg(canvas, quality);
        if (blob.size <= maxOutputSize) return blob;
      }
      scale *= 0.82;
    }
    if (blob?.size <= maxOutputSize) return blob;
    throw new Error('Foto masih terlalu besar setelah diperkecil. Pilih foto yang lebih kecil.');
  } finally {
    decoded.release();
  }
}

function setupVideoUpload({ inputs, pickers, captionInput, selection, form, ui, action }) {
  const fileInputs = inputs.filter(Boolean);
  if (!fileInputs.length || !captionInput || !selection || !form) return;
  let selectedVideo = null;
  pickers.forEach((picker) => {
    if (picker instanceof HTMLLabelElement) return;
    picker.addEventListener('click', () => {
      const input = fileInputs.find((fileInput) => fileInput.id === picker.dataset.fileInput);
      if (input && !input.disabled) input.click();
    });
  });
  form.addEventListener('reset', () => {
    selectedVideo = null;
    selection.hidden = true;
  });
  fileInputs.forEach((input) => input.addEventListener('change', () => {
    const file = input.files?.[0];
    selectedVideo = null;
    if (!file) {
      selection.hidden = true;
      ui.status('Belum ada video yang dipilih.');
      return;
    }
    try {
      getVideoContentType(file);
      selectedVideo = file;
      fileInputs.filter((otherInput) => otherInput !== input).forEach((otherInput) => { otherInput.value = ''; });
      selection.textContent = `${file.name} · ${(file.size / (1024 * 1024)).toFixed(1)} MB${file.size > ui.maxVideoSize ? ' · akan dikompres otomatis sebelum diunggah' : ''}`;
      selection.hidden = false;
      ui.status('Video siap diunggah.');
    } catch (error) {
      fileInputs.forEach((fileInput) => { fileInput.value = ''; });
      selection.hidden = true;
      ui.status(error.message, 'error');
    }
  }));

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!selectedVideo) {
      ui.status('Pilih video dari perangkat terlebih dahulu.', 'error');
      return;
    }
    const submit = form.querySelector('button[type="submit"]');
    submit.disabled = true;
    ui.status('Menyiapkan upload video…');
    let reservationId = null;
    try {
      if (selectedVideo.size > ui.maxVideoSize) {
        const originalName = selectedVideo.name;
        const compressedVideo = await compressVideoForUpload(
          selectedVideo,
          ui.maxVideoSize,
          (percent, stage) => {
            const message = stage === 'upload'
              ? `Mengirim video ke server kompresi (${percent}%)…`
              : stage === 'encode'
                ? 'Server sedang mengompres video…'
                : stage === 'download'
                  ? `Mengunduh hasil kompresi (${percent}%)…`
                  : `Kompresi server selesai (${percent}%).`;
            ui.status(message);
          },
          action,
          ui.getSession(),
        );
        selectedVideo = compressedVideo;
        selection.textContent = `${originalName} · dikompres menjadi ${(compressedVideo.size / (1024 * 1024)).toFixed(1)} MB`;
      }
      const contentType = getVideoContentType(selectedVideo, ui.maxVideoSize);
      const prepared = await callArchive(
        action,
        { contentType, size: selectedVideo.size, caption: captionInput.value.trim() },
        ui.getSession(),
      );
      reservationId = prepared.upload?.id;
      if (!reservationId || !prepared.upload?.objectName || !prepared.upload?.token) {
        throw new Error('Layanan arsip tidak menyiapkan tautan upload yang valid.');
      }
      await uploadSignedVideo(selectedVideo, contentType, prepared.upload, (percent) => {
        ui.status(`Mengunggah video langsung ke penyimpanan (${percent}%)…`);
      });
      ui.status('Memeriksa video yang diunggah…');
      const result = await callArchive(
        `${action}_complete`,
        { id: reservationId },
        ui.getSession(),
      );
      reservationId = null;
      form.reset();
      selectedVideo = null;
      selection.hidden = true;
      if (result.video) {
        renderVideos([result.video, ...ui.getVideos().filter((item) => item.id !== result.video.id)], ui);
      } else {
        await ui.refresh();
      }
      ui.status('Video berhasil disimpan.', 'success');
    } catch (error) {
      let message = error.message || 'Unggah video gagal.';
      if (reservationId) {
        try {
          await callArchive(`${action}_abort`, { id: reservationId }, ui.getSession());
        } catch (cleanupError) {
          console.error('Video upload cleanup failed', cleanupError);
          message += ' Reservasi upload gagal dibersihkan; coba muat ulang arsip sebelum mencoba lagi.';
        }
      }
      ui.status(message, 'error');
    } finally {
      submit.disabled = ui.getVideos().length >= ui.maxVideos;
    }
  });
}

setupVideoUpload({
  inputs: [archiveVideoInput, archiveVideoFileInput],
  pickers: [...(archiveVideoForm?.querySelectorAll('.video-picker-trigger') || [])],
  captionInput: archiveVideoCaption,
  selection: archiveVideoSelection,
  form: archiveVideoForm,
  ui: archiveVideoUi,
  action: 'video_upload',
});

if (profileAccessForm && profileVisitorName && profileVisitorBirthdate && profileAccess
  && profileVerified && profileWelcome && profileWelcomeName && profileContent && profileLock
  && profileStoryForm && profileStoryTitle && profileStoryBody && profileStoryTheme && profileStoryCount && profileStoryList
  && profileVideoForm && profileVideoInput && profileVideoCaption && profileVideoSelection) {
  profileAccessForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const submit = profileAccessForm.querySelector('button[type="submit"]');
    submit.disabled = true;
    setProfileStatus('Memverifikasi nama…');
    try {
      const result = await callArchive('portfolio_unlock', {
        name: profileVisitorName.value,
        birthdate: profileVisitorBirthdate.value,
      }, null);
      profileSession = result.session;
      await refreshProfile();
      profileAccess.hidden = true;
      profileWelcomeName.textContent = result.visitorName || profileVisitorName.value.trim();
      profileVerified.hidden = false;
      setProfileStatus('Nama terverifikasi.', 'success');
      profileWelcomeTimer = window.setTimeout(() => {
        profileWelcomeTimer = null;
        if (!profileSession) return;
        profileVerified.hidden = true;
        profileWelcome.hidden = false;
        profileWelcomeTimer = window.setTimeout(() => {
          profileWelcomeTimer = null;
          if (!profileSession) return;
          profileWelcome.hidden = true;
          profileContent.hidden = false;
          setProfileStatus(`Portofolio terbuka untuk ${profileWelcomeName.textContent}.`, 'success');
          profileContent.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 5000);
      }, 2000);
    } catch (error) {
      window.clearTimeout(profileWelcomeTimer);
      profileWelcomeTimer = null;
      profileSession = null;
      profileVerified.hidden = true;
      profileWelcome.hidden = true;
      profileContent.hidden = true;
      profileAccess.hidden = false;
      setProfileStatus(error.message || 'Nama tidak terdaftar.', 'error');
    } finally {
      submit.disabled = false;
    }
  });

  profileStoryForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const submit = profileStoryForm.querySelector('button[type="submit"]');
    submit.disabled = true;
    setProfileStatus('Menyimpan cerita…');
    try {
      const result = await callArchive(
        'secret_room_story_create',
        {
          title: profileStoryTitle.value,
          body: profileStoryBody.value,
          theme: profileStoryTheme.value,
          backgroundImage: await getProfileStoryBackground(),
        },
        profileSession,
      );
      profileStoryForm.reset();
      profileStories = [result.story, ...profileStories];
      renderStories(profileStories, profileStoryList, 'secret_room_story_delete', refreshProfile, setProfileStatus, profileSession);
      profileStoryCount.textContent = `${profileStories.length}/2`;
      setProfileStatus('Cerita berhasil disimpan.', 'success');
    } catch (error) {
      setProfileStatus(error.message || 'Cerita gagal disimpan.', 'error');
    } finally {
      submit.disabled = profileStories.length >= 2;
    }
  });

  profileLock.addEventListener('click', () => {
    window.clearTimeout(profileWelcomeTimer);
    profileWelcomeTimer = null;
    profileSession = null;
    profileStories = [];
    profileVideos = [];
    profileStoryList.replaceChildren();
    clearPrivateVideoList(profileVideoList);
    profileStoryForm.reset();
    profileVideoForm.reset();
    profileVisitorName.value = '';
    profileVisitorBirthdate.value = '';
    profileWelcomeName.textContent = '';
    profileVerified.hidden = true;
    profileWelcome.hidden = true;
    profileContent.hidden = true;
    profileAccess.hidden = false;
    setProfileStatus('Portofolio terkunci. Masukkan nama untuk membukanya.');
    privateSections.forEach((section) => { section.hidden = true; });
    window.location.hash = '#beranda';
  });
}

document.querySelector('.profile-portrait img')?.addEventListener('error', (event) => {
  event.currentTarget.hidden = true;
});

if (archiveForm && archivePin && archiveStatus && archiveContent && archiveLock && archiveLoginLock && storyForm && storyTitle && storyBody && storyTheme && storyList && photoUploadForm && photoInput && photoFileInput && photoList && photoCount && photoEmpty && photoCaptionInput && photoPreview && photoPreviewImage && photoPreviewCaption) {
  archiveForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    setArchiveStatus('Memeriksa PIN…');
    const submit = archiveForm.querySelector('button[type="submit"]');
    submit.disabled = true;
    try {
      const result = await callArchive('unlock', { pin: archivePin.value }, null);
      archiveSession = result.session;
      archiveForm.hidden = true;
      archiveContent.hidden = false;
      await refreshArchive();
      setArchiveStatus('Arsip terbuka.', 'success');
    } catch (error) {
      archiveSession = null;
      archiveContent.hidden = true;
      archiveForm.hidden = false;
      archivePin.value = '';
      setArchiveStatus(error.message, 'error');
    } finally {
      submit.disabled = false;
    }
  });

  archiveLock.addEventListener('click', () => {
    lockArchive();
    archiveLoginLock.hidden = false;
    returnToHome();
  });
  archiveLoginLock.addEventListener('click', () => {
    archivePin.value = '';
    returnToHome();
  });

  storyForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const submit = storyForm.querySelector('button[type="submit"]');
    submit.disabled = true;
    setArchiveStatus('Menyimpan cerita…');
    try {
      const backgroundImage = await getArchiveStoryBackground();
      await callArchive('create', {
        title: storyTitle.value,
        body: storyBody.value,
        theme: storyTheme.value,
        backgroundImage,
      });
      storyForm.reset();
      await refreshArchive();
      setArchiveStatus('Cerita berhasil disimpan.', 'success');
    } catch (error) {
      setArchiveStatus(error.message, 'error');
    } finally {
      submit.disabled = false;
    }
  });

  const handlePhotoSelection = (event) => {
    clearPhotoPreview();
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) {
      setArchiveStatus('Belum ada foto yang dipilih.', 'info');
      return;
    }
    if (!isImageFile(file)) {
      selectedPhotoFile = null;
      setArchiveStatus('File yang dipilih bukan gambar.', 'error');
      photoInput.value = '';
      photoFileInput.value = '';
      return;
    }
    selectedPhotoFile = file;
    if (input === photoInput) photoFileInput.value = '';
    else photoInput.value = '';
    photoPreviewUrl = URL.createObjectURL(file);
    photoPreviewImage.src = photoPreviewUrl;
    photoPreviewCaption.textContent = `${file.name} · ${(file.size / (1024 * 1024)).toFixed(1)} MB sebelum dikompres${photoCaptionInput.value.trim() ? ` · ${photoCaptionInput.value.trim()}` : ''}`;
    photoPreview.hidden = false;
    setArchiveStatus('Foto siap. Foto akan diperkecil dan diubah ke JPG sebelum diunggah.');
  };
  photoInput.addEventListener('change', handlePhotoSelection);
  photoFileInput.addEventListener('change', handlePhotoSelection);
  photoCaptionInput.addEventListener('input', () => {
    if (!selectedPhotoFile) return;
    const caption = photoCaptionInput.value.trim();
    photoPreviewCaption.textContent = `${selectedPhotoFile.name} · ${(selectedPhotoFile.size / (1024 * 1024)).toFixed(1)} MB sebelum dikompres${caption ? ` · ${caption}` : ''}`;
  });

  photoUploadForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const file = selectedPhotoFile;
    if (!file) {
      setArchiveStatus('Pilih foto dari perangkat terlebih dahulu.', 'error');
      return;
    }

    const submit = photoUploadForm.querySelector('button[type="submit"]');
    submit.disabled = true;
    setArchiveStatus('Menyiapkan foto untuk diunggah…');
    try {
      const compressedPhoto = await preparePhoto(file);
      setArchiveStatus(`Mengunggah foto privat (${(compressedPhoto.size / (1024 * 1024)).toFixed(1)} MB)…`);
      const uploadResult = await callArchive('upload', { image: compressedPhoto, caption: photoCaptionInput.value.trim() });
      photoUploadForm.reset();
      selectedPhotoFile = null;
      clearPhotoPreview();
      if (uploadResult.photo) {
        const existing = archivePhotos.filter((photo) => photo.id !== uploadResult.photo.id);
        renderPhotos([uploadResult.photo, ...existing]);
        setArchiveStatus('Foto berhasil disimpan secara privat.', 'success');
      } else {
        await refreshArchive();
        setArchiveStatus('Foto berhasil disimpan secara privat.', 'success');
      }
    } catch (error) {
      setArchiveStatus(error.message || 'Unggah foto gagal.', 'error');
    } finally {
      submit.disabled = false;
    }
  });
}

if (secretRoomAccessForm && secretRoomName && secretRoomPin && secretRoomLoginLock && secretRoomStatus && secretRoomContent && secretRoomLock
  && secretRoomStoryForm && secretRoomStoryTitle && secretRoomStoryBody && secretRoomStoryTheme && secretRoomStoryList
  && secretRoomPhotoList && secretRoomPhotoCount && secretRoomPhotoEmpty && secretRoomPhotoForm
  && secretRoomPhotoInput && secretRoomPhotoFileInput && secretRoomPhotoCaption
  && secretRoomPhotoPreview && secretRoomPhotoPreviewImage && secretRoomPhotoPreviewCaption) {
  secretRoomAccessForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const mode = event.submitter?.value === 'create' ? 'create' : 'unlock';
    const roomName = secretRoomName.value.trim();
    const pin = secretRoomPin.value.trim();
    const buttons = secretRoomAccessForm.querySelectorAll('button[type="submit"]');
    buttons.forEach((button) => { button.disabled = true; });
    setSecretRoomStatus(mode === 'create' ? 'Membuat ruang rahasia…' : 'Mencari ruang…');

    try {
      const result = await callArchive(`secret_room_${mode}`, { roomName, pin }, null);
      secretRoomSession = result.session;
      await refreshSecretRoom();
      secretRoomAccessForm.hidden = true;
      secretRoomContent.hidden = false;
      secretRoomName.value = '';
      secretRoomPin.value = '';
      setSecretRoomStatus(
        mode === 'create'
          ? 'Ruang berhasil dibuat. Simpan nama ruang dan PIN; keduanya diperlukan untuk masuk.'
          : 'Ruang rahasia terbuka.',
        'success',
      );
    } catch (error) {
      secretRoomSession = null;
      secretRoomContent.hidden = true;
      secretRoomAccessForm.hidden = false;
      setSecretRoomStatus(error.message || 'Ruang rahasia gagal dibuka.', 'error');
    } finally {
      buttons.forEach((button) => { button.disabled = false; });
    }
  });

  secretRoomLock.addEventListener('click', () => {
    secretRoomSession = null;
    secretRoomPhotos = [];
    secretRoomVideos = [];
    secretRoomStories = [];
    secretRoomStoryList.replaceChildren();
    secretRoomPhotoList.replaceChildren();
    clearPrivateVideoList(secretRoomVideoList);
    secretRoomPhotoForm.reset();
    secretRoomVideoForm.reset();
    selectedRoomPhoto = null;
    clearRoomPhotoPreview();
    secretRoomContent.hidden = true;
    secretRoomAccessForm.hidden = false;
    secretRoomName.value = '';
    secretRoomPin.value = '';
    secretRoomLoginLock.hidden = false;
    setSecretRoomStatus('Ruang terkunci. Masukkan sandi untuk membukanya.');
    returnToHome();
  });
  secretRoomLoginLock.addEventListener('click', () => {
    secretRoomName.value = '';
    secretRoomPin.value = '';
    returnToHome();
  });

  secretRoomStoryForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const submit = secretRoomStoryForm.querySelector('button[type="submit"]');
    submit.disabled = true;
    setSecretRoomStatus('Menyimpan cerita…');
    try {
      const result = await callArchive(
        'secret_room_story_create',
        {
          title: secretRoomStoryTitle.value,
          body: secretRoomStoryBody.value,
          theme: secretRoomStoryTheme.value,
          backgroundImage: await getSecretRoomStoryBackground(),
        },
        secretRoomSession,
      );
      secretRoomStoryForm.reset();
      secretRoomStories = [result.story, ...secretRoomStories];
      renderStories(secretRoomStories, secretRoomStoryList, 'secret_room_story_delete', refreshSecretRoom, setSecretRoomStatus, secretRoomSession);
      setSecretRoomStatus('Cerita berhasil disimpan.', 'success');
    } catch (error) {
      setSecretRoomStatus(error.message, 'error');
    } finally {
      submit.disabled = false;
    }
  });

  let selectedRoomPhoto = null;
  let roomPhotoPreviewUrl = null;
  const clearRoomPhotoPreview = () => {
    if (roomPhotoPreviewUrl) URL.revokeObjectURL(roomPhotoPreviewUrl);
    roomPhotoPreviewUrl = null;
    secretRoomPhotoPreviewImage.removeAttribute('src');
    secretRoomPhotoPreview.hidden = true;
    secretRoomPhotoPreviewCaption.textContent = '';
  };
  const handleRoomPhotoSelection = (event) => {
    clearRoomPhotoPreview();
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) {
      setSecretRoomStatus('Belum ada foto yang dipilih.');
      return;
    }
    if (!isImageFile(file)) {
      selectedRoomPhoto = null;
      secretRoomPhotoInput.value = '';
      secretRoomPhotoFileInput.value = '';
      setSecretRoomStatus('File yang dipilih bukan gambar.', 'error');
      return;
    }
    selectedRoomPhoto = file;
    if (input === secretRoomPhotoInput) secretRoomPhotoFileInput.value = '';
    else secretRoomPhotoInput.value = '';
    roomPhotoPreviewUrl = URL.createObjectURL(file);
    secretRoomPhotoPreviewImage.src = roomPhotoPreviewUrl;
    secretRoomPhotoPreviewCaption.textContent = `${file.name} · ${(file.size / (1024 * 1024)).toFixed(1)} MB sebelum dikompres`;
    secretRoomPhotoPreview.hidden = false;
    setSecretRoomStatus('Foto siap. Foto akan diperkecil sebelum diunggah.');
  };
  secretRoomPhotoInput.addEventListener('change', handleRoomPhotoSelection);
  secretRoomPhotoFileInput.addEventListener('change', handleRoomPhotoSelection);
  secretRoomPhotoCaption.addEventListener('input', () => {
    if (!selectedRoomPhoto) return;
    const caption = secretRoomPhotoCaption.value.trim();
    secretRoomPhotoPreviewCaption.textContent = `${selectedRoomPhoto.name} · ${(selectedRoomPhoto.size / (1024 * 1024)).toFixed(1)} MB sebelum dikompres${caption ? ` · ${caption}` : ''}`;
  });

  secretRoomPhotoForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (!selectedRoomPhoto) {
      setSecretRoomStatus('Pilih foto dari perangkat terlebih dahulu.', 'error');
      return;
    }
    const submit = secretRoomPhotoForm.querySelector('button[type="submit"]');
    submit.disabled = true;
    setSecretRoomStatus('Menyiapkan foto untuk diunggah…');
    try {
      const compressedPhoto = await preparePhoto(selectedRoomPhoto);
      setSecretRoomStatus(`Mengunggah foto (${(compressedPhoto.size / (1024 * 1024)).toFixed(1)} MB)…`);
      const result = await callArchive(
        'secret_room_photo_upload',
        { image: compressedPhoto, caption: secretRoomPhotoCaption.value.trim() },
        secretRoomSession,
      );
      secretRoomPhotoForm.reset();
      selectedRoomPhoto = null;
      clearRoomPhotoPreview();
      if (result.photo) {
        renderPhotos([result.photo, ...secretRoomPhotos.filter((photo) => photo.id !== result.photo.id)], secretRoomPhotoUi);
      } else {
        await refreshSecretRoom();
      }
      setSecretRoomStatus('Foto berhasil disimpan di ruang ini.', 'success');
    } catch (error) {
      setSecretRoomStatus(error.message || 'Unggah foto gagal.', 'error');
    } finally {
      submit.disabled = false;
    }
  });
}

setupVideoUpload({
  inputs: [secretRoomVideoInput, secretRoomVideoFileInput],
  pickers: [...(secretRoomVideoForm?.querySelectorAll('.video-picker-trigger') || [])],
  captionInput: secretRoomVideoCaption,
  selection: secretRoomVideoSelection,
  form: secretRoomVideoForm,
  ui: secretRoomVideoUi,
  action: 'secret_room_video_upload',
});

setupVideoUpload({
  inputs: [profileVideoInput, profileVideoFileInput],
  pickers: [...(profileVideoForm?.querySelectorAll('.video-picker-trigger') || [])],
  captionInput: profileVideoCaption,
  selection: profileVideoSelection,
  form: profileVideoForm,
  ui: profileVideoUi,
  action: 'secret_room_video_upload',
});
