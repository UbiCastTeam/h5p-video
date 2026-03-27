/** @namespace H5P */
H5P.VideoUbicast = (function ($) {

  let numInstances = 0;

  /**
   * UbiCast's video platform (Nudgis) video player for H5P.
   * Only supported on Nudgis 14+ version
   * H5P-video behaviour supported options : autoplay (OK), controls (OK), deactivateSound (OK), disableFullscreen (OK), disableRemotePlayback (N/A), fit (OK), loop (OK), poster (N/A), startAt (OK), tracks (SOON)
   * @class
   * @param {Array} sources Video files to use
   * @param {Object} options Settings for the player
   * @param {Object} l10n Localization strings
   */
  function UbicastPlayer(sources, options, l10n) {
    const self = this;

    // Player states
    let iframe;
    let isLoaded = false;
    let currentTime = 0;
    let duration = 0;
    let volume = 100;
    let isMuted = false;
    let playbackRate = 1.0;

    const id = `h5p-ubicast-${++numInstances}`;
    const iframeOrigin = getOrigin(sources[0].path);
    const iframeUrl = buildIframeUrl(sources[0].path, options);

    const $wrapper = $('<div />');
    const $placeholder = $('<div/>', {
      id: id,
      html: `<div class="h5p-video-loading" style="height: 100%; min-height: 200px; display: block; z-index: 100;" aria-label="${l10n.loading}"></div>`,
      style: 'width: 100%; height: 100%;'
    }).appendTo($wrapper);

    /**
     * Send a postMessage command to the Ubicast player iframe.
     *
     * @private
     * @param {String|Object} message
     */
    const send = (message) => {
      if (iframe && iframe.contentWindow) {
        iframe.contentWindow.postMessage(message, iframeOrigin);
      }
    };

    /**
     * Handle messages received from the Ubicast player iframe.
     *
     * @private
     * @param {MessageEvent} event
     */
    const onMessage = (event) => {
      if (!iframe || event.source !== iframe.contentWindow) {
        return;
      }
      if (!event.data || event.data.source !== 'ubicast-player') {
        return;
      }

      const data = event.data;

      switch (data.messageType) {
        case 'playerData':
          break;

        case 'durationChange':
          duration = data.duration;
          // First reception of durationChange event means the player is initialized
          if (!isLoaded) {
            isLoaded = true;
            $placeholder.find('.h5p-video-loading').remove();
            self.setVolume(volume);
            self.trigger('ready');
            self.trigger('loaded');
            self.trigger('resize');
            if (!options.autoplay) {
              self.toPause = true;
            }
          }
          break;

        case 'stateChange':
          handleStateChange(data.state);
          break;

        case 'timeChangeAcc':
          currentTime = data.time;
          break;

        case 'volumeChange':
          volume = data.volume;
          isMuted = data.muted;
          break;

        case 'playbackRateChange':
          playbackRate = data.rate;
          self.trigger('playbackRateChange', data.rate);
          break;

        case 'errorMessage':
          // We don't show Nudgis error messages to avoid confusion to the end user.
          self.trigger('error', l10n.unknownError);
          break;

        case 'videoEnd':
          self.trigger('stateChange', H5P.Video.ENDED);
          if (options.loop) {
            self.seek(0);
            self.play();
          }
          break;
      }
    };

    /**
     * Map Ubicast state strings to H5P.Video state constants.
     *
     * @private
     * @param {String} state
     */
    const handleStateChange = (state) => {
      const stateMap = {
        'PLAYING': H5P.Video.PLAYING,
        'PAUSED': H5P.Video.PAUSED,
        'BUFFERING': H5P.Video.BUFFERING,
        'IDLE': H5P.Video.VIDEO_CUED,
      };
      if (state === 'ERROR') {
        self.trigger('error', l10n.unknownError);
      }
      else if (stateMap[state] !== undefined) {
        if (self.toPause) {
          // if video buffering, was likely paused already - skip
          if (stateMap[state] === H5P.Video.BUFFERING) {
            delete self.toPause;
          }
          else {
            self.pause();
          }
        }
        self.trigger('stateChange', stateMap[state]);
      }
    };

    /**
     * Create and inject the Ubicast iframe.
     *
     * @private
     */
    const createPlayer = () => {
      if (!$placeholder.is(':visible') || iframe !== undefined) {
        return;
      }

      iframe = document.createElement('iframe');
      iframe.src = iframeUrl;
      if (!options.disableFullscreen) {
        iframe.setAttribute('allowfullscreen', '');
        iframe.setAttribute('allow', 'autoplay; fullscreen');
      } else {
        iframe.setAttribute('allow', 'autoplay');
      }
      
      iframe.style.cssText = 'border: none; width: 100%; height: 100%; display: block;';

      window.addEventListener('message', onMessage);

      $placeholder.empty().append(iframe);
    };

    /**
     * Appends the video player to the DOM.
     *
     * @public
     * @param {jQuery} $container
     */
    self.appendTo = ($container) => {
      $container.addClass('h5p-ubicast').append($wrapper);
      createPlayer();
    };

    /**
     * Start the video.
     *
     * @public
     */
    self.play = () => {
      if (!isLoaded) {
        self.on('ready', self.play);
        return;
      }
      send('play');
    };

    /**
     * Pause the video.
     *
     * @public
     */
    self.pause = () => {
      send('pause');
    };

    /**
     * Seek video to given time.
     *
     * @public
     * @param {Number} time
     */
    self.seek = (time) => {
      currentTime = time;
      send({seek: time});
    };

    /**
     * Recreate player with initial time
     *
     * @public
     * @param {Number} time
     */
    self.resetPlayback = function (time) {
      if (iframe && isLoaded && self.videoLoaded) {
        self.seek(time);
        self.pause();
      }
      else {
        self.seekToTime = time;
      }
    }

    /**
     * Check if video is loaded and ready to play.
     *
     * @public
     * @returns {Boolean}
     */
    self.isLoaded = () => isLoaded;

    /**
     * @public
     * @returns {Number} Seconds elapsed since beginning of video
     */
    self.getCurrentTime = () => {
      if (!iframe) {
        return;
      }
      return currentTime;
    };

    /**
     * @public
     * @returns {Number} Video duration in seconds
     */
    self.getDuration = () => duration;

    /**
     * Mute the video.
     *
     * @public
     */
    self.mute = () => {
      isMuted = true;
      send('mute');
    };

    /**
     * Unmute the video.
     *
     * @public
     */
    self.unMute = () => {
      isMuted = false;
      send('unmute');
    };

    /**
     * @public
     * @returns {Boolean}
     */
    self.isMuted = () => isMuted;

    /**
     * Get the video player's current sound volume.
     *
     * @public
     * @returns {Number} Between 0 and 100.
     */
    self.getVolume = () => volume;

    /**
     * Set the video player's sound volume.
     *
     * @public
     * @param {Number} level Between 0 and 100.
     */
    self.setVolume = (level) => {
      volume = level;
      send({volume: Math.round(level)});
    };

    /**
     * Get list of available playback rates.
     *
     * @public
     * @returns {Array}
     */
    self.getPlaybackRates = () => [0.5,1.0,2.0];

    /**
     * Get the current playback rate.
     *
     * @public
     * @returns {Number}
     */
    self.getPlaybackRate = () => playbackRate;

    /**
     * Set the current playback rate.
     *
     * @public
     * @param {Number} rate
     */
    self.setPlaybackRate = (rate) => {
      playbackRate = Number(rate);
      send({setPlaybackRate: playbackRate});
      self.trigger('playbackRateChange', rate);
    };

    // Buffered amount is not exposed by the Nudgis iframe API
    self.getBuffered = () => 0;

    // Quality switching is not available via the Nudgis iframe API
    self.getQualities = () => {};
    self.getQuality = () => {};
    self.setQuality = () => {};

    // Captions are managed within the Ubicast player UI and not exposed via postMessage
    self.getCaptionsTrack = () => {};
    self.setCaptionsTrack = () => {};

    self.on('resize', () => {
      if (!$wrapper.is(':visible')) {
        return;
      }

      if (iframe === undefined) {
        createPlayer();
        return;
      }

      const width = $wrapper[0].clientWidth;
      const height = options.fit ? $wrapper[0].clientHeight : width * (9 / 16);

      $wrapper.css({
        width: '100%',
        height: height + 'px'
      });
    });
  }

  /**
   * Check to see if we can play any of the given sources.
   *
   * @public
   * @static
   * @param {Array} sources
   * @returns {Boolean}
   */
  UbicastPlayer.canPlay = (sources) => {
    return isNudgisUrl(sources[0].path);
  };

  /**
   * Detect if a URL is from a Nudgis (UbiCast) server by path pattern. 
   * Matches permalink URLs (/permalink/<oid>/).
   *
   * @private
   * @param {String} url
   * @returns {Boolean}
   */
  const isNudgisUrl = async (url) => {
    let hostname, pathname;
    try {
      ({ hostname, pathname } = new URL(url));
    }
    catch (e) {
      return false;
    }

    let pingEndpoint = "https://" + hostname + "/api/v2/";
    const response = await fetch(pingEndpoint);
    if (response.status !== 200) {
      return false;
    }
    const body = await response.json();
    if (!body.success || !body.mediaserver)
      return false;

    if (/\/permalink\/[a-z0-9]+\//i.test(pathname)) {
      return true;
    }
    // Login redirect URL: /login/?next=permalink/sample/iframe/...
    const loginMatch = url.match(/\/login\/\?next=([^#]*)/);
    if (loginMatch) {
      const next = loginMatch[1];
      return /\/permalink\/[a-z0-9]+\//i.test(next);
    }
    return false;
  };

  /**
   * Extract the origin (protocol + host) from a URL for postMessage targeting.
   *
   * @private
   * @param {String} url
   * @returns {String}
   */
  const getOrigin = (url) => {
    try {
      return new URL(url).origin;
    }
    catch (e) {
      return '*';
    }
  };

  /**
   * Build the Nudgis iframe embed URL from a source URL.
   * Converts permalink and video page URLs to their /iframe/ variant,
   * and merges in the necessary query string and hash parameters for H5P integration.
   *
   * Backend parameters (query string): no_cookies_banner, no_title_bar, no_side_bar, notabs, audio
   * Frontend parameters (hash): autoload, start, end, autoplay, mute, volume, controls, subtitles, autopilot
   * 
   * @private
   * @param {String} url
   * @param {Object} options
   * @returns {String}
   */
  const buildIframeUrl = (url, options) => {
    const hashIndex = url.indexOf('#');
    const beforeHash = hashIndex !== -1 ? url.slice(0, hashIndex) : url;
    const existingHash = hashIndex !== -1 ? url.slice(hashIndex + 1) : '';

    // Split path from existing query string
    const queryIndex = beforeHash.indexOf('?');
    const path = queryIndex !== -1 ? beforeHash.slice(0, queryIndex) : beforeHash;
    const existingQuery = queryIndex !== -1 ? beforeHash.slice(queryIndex + 1) : '';

    // Ensure the URL points to the /iframe/ embed endpoint
    const iframePath = /\/iframe\//.test(path) ? path : path.replace(/\/?$/, '/iframe/');

    // Parse existing backend (query string) params
    const queryParams = {};
    if (existingQuery) {
      existingQuery.split('&').forEach((param) => {
        const eqIndex = param.indexOf('=');
        if (eqIndex !== -1) {
          queryParams[param.slice(0, eqIndex)] = param.slice(eqIndex + 1);
        }
        else if (param) {
          queryParams[param] = null; // boolean flag
        }
      });
    }

    // Apply sensible defaults for H5P embedding (only if not already specified in the source URL)
    if (!('no_cookies_banner' in queryParams)) {
      queryParams['no_cookies_banner'] = null;
    }
    if (!('no_title_bar' in queryParams)) {
      queryParams['no_title_bar'] = null;
    }
    if (!('no_side_bar' in queryParams)) {
      queryParams['no_side_bar'] = null;
    }

    const queryString = Object.entries(queryParams)
      .map(([k, v]) => v !== null ? `${k}=${v}` : k)
      .join('&');

    // Parse existing frontend (hash) params
    const hashParams = {};
    if (existingHash) {
      existingHash.split('&').forEach((param) => {
        const eqIndex = param.indexOf('=');
        if (eqIndex !== -1) {
          hashParams[param.slice(0, eqIndex)] = param.slice(eqIndex + 1);
        }
        else if (param) {
          hashParams[param] = null; // boolean flag
        }
      });
    }

    // Ensure the player loads automatically so the postMessage API is ready 
    hashParams['autoload'] = 'yes';
    
    hashParams['controls'] = options.controls ? 'yes' : 'no';

    hashParams['autoplay'] = options.autoplay ? 'yes' : 'no';

    if (options.startAt) {
      hashParams['start'] = options.startAt;
    }

    const hashString = Object.entries(hashParams)
      .map(([k, v]) => v !== null ? `${k}=${v}` : k)
      .join('&');

    return `${iframePath}?${queryString}#${hashString}`;
  };

  return UbicastPlayer;
})(H5P.jQuery);

// Register video handler
H5P.videoHandlers = H5P.videoHandlers || [];
H5P.videoHandlers.push(H5P.VideoUbicast);