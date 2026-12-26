/**
 * Responsive sequential Adsterra placement loader.
 * Ensures only visible ad slots load for the current viewport and prevents
 * global window.atOptions collisions across multiple iframe banner units.
 */
(function initAdPlacements() {
  const BANNER_728X90 = {
    key: 'ccc4487b20985b16aa26bf19f68adecb',
    format: 'iframe',
    height: 90,
    width: 728,
    params: {}
  };

  const BANNER_300X250 = {
    key: '4f8d9837794ff19f35d9e686fc8b1d6c',
    format: 'iframe',
    height: 250,
    width: 300,
    params: {}
  };

  const BANNER_160X600 = {
    key: '8c7c3e780bee415243f342e1a00abc94',
    format: 'iframe',
    height: 600,
    width: 160,
    params: {}
  };

  const BANNER_160X300 = {
    key: 'f43f2d261a95ecb0b8ddc1381d9d650e',
    format: 'iframe',
    height: 300,
    width: 160,
    params: {}
  };

  function markBlocked(sectionEl) {
    if (sectionEl) sectionEl.classList.add('is-blocked');
  }

  function loadBannerInto(frameEl, sectionEl, options) {
    return new Promise((resolve) => {
      if (!frameEl || !sectionEl) return resolve(false);

      frameEl.style.width = `${options.width}px`;
      frameEl.style.minHeight = `${options.height}px`;

      window.atOptions = {
        key: options.key,
        format: options.format,
        height: options.height,
        width: options.width,
        params: options.params
      };

      const script = document.createElement('script');
      script.async = false;
      script.setAttribute('data-cfasync', 'false');
      script.src = `https://bicea.org/22/${options.key}`;
      script.addEventListener('load', () => resolve(true));
      script.addEventListener('error', () => {
        markBlocked(sectionEl);
        resolve(false);
      });
      frameEl.appendChild(script);
    });
  }

  async function mountAds() {
    const nativeScript = document.getElementById('adsterraNativeScript');
    const nativeSection = document.getElementById('nativeAdSection');
    if (nativeScript && nativeSection) {
      nativeScript.addEventListener('error', () => markBlocked(nativeSection));
    }

    const bottomSection = document.getElementById('bottomAdSection');
    const bottomFrame = document.getElementById('bottomAdFrame');
    if (bottomSection && bottomFrame && bottomFrame.parentElement) {
      const availableWidth = bottomFrame.parentElement.clientWidth - 24;
      const bottomUnit = availableWidth >= 728 ? BANNER_728X90 : BANNER_300X250;
      await loadBannerInto(bottomFrame, bottomSection, bottomUnit);
    }

    const leftSection = document.getElementById('leftAdSection');
    const leftFrame = document.getElementById('leftAdFrame');
    const desktopLeftVisible = window.matchMedia('(min-width: 1024px) and (hover: hover) and (pointer: fine)').matches;
    if (leftSection && leftFrame && desktopLeftVisible && window.getComputedStyle(leftSection).display !== 'none') {
      const leftUnit = window.innerHeight >= 760 ? BANNER_160X600 : BANNER_160X300;
      await loadBannerInto(leftFrame, leftSection, leftUnit);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mountAds, { once: true });
  } else {
    mountAds();
  }
})();
