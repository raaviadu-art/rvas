/**
 * Copyright 2018 Google Inc. All Rights Reserved.
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *     http://www.apache.org/licenses/LICENSE-2.0
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

// If the loader is already loaded, just stop.
if (!self.define) {
  let registry = {};

  // Used for `eval` and `importScripts` where we can't get script URL by other means.
  // In both cases, it's safe to use a global var because those functions are synchronous.
  let nextDefineUri;

  const singleRequire = (uri, parentUri) => {
    uri = new URL(uri + ".js", parentUri).href;
    return registry[uri] || (
      
        new Promise(resolve => {
          if ("document" in self) {
            const script = document.createElement("script");
            script.src = uri;
            script.onload = resolve;
            document.head.appendChild(script);
          } else {
            nextDefineUri = uri;
            importScripts(uri);
            resolve();
          }
        })
      
      .then(() => {
        let promise = registry[uri];
        if (!promise) {
          throw new Error(`Module ${uri} didn’t register its module`);
        }
        return promise;
      })
    );
  };

  self.define = (depsNames, factory) => {
    const uri = nextDefineUri || ("document" in self ? document.currentScript.src : "") || location.href;
    if (registry[uri]) {
      // Module is already loading or loaded.
      return;
    }
    let exports = {};
    const require = depUri => singleRequire(depUri, uri);
    const specialDeps = {
      module: { uri },
      exports,
      require
    };
    registry[uri] = Promise.all(depsNames.map(
      depName => specialDeps[depName] || require(depName)
    )).then(deps => {
      factory(...deps);
      return exports;
    });
  };
}
define(['./workbox-7e5eb42b'], (function (workbox) { 'use strict';

  self.skipWaiting();
  workbox.clientsClaim();
  /**
   * The precacheAndRoute() method efficiently caches and responds to
   * requests for URLs in the manifest.
   * See https://goo.gl/S9QRab
   */
  workbox.precacheAndRoute([{
    "url": "pwa-maskable-512x512.png",
    "revision": "3872b37fd0e1e9764127d86c6b010b0b"
  }, {
    "url": "pwa-512x512.png",
    "revision": "aa93f3d79ce89aafe4c9e570b1fd486a"
  }, {
    "url": "pwa-192x192.png",
    "revision": "f2dcceb7f357c326573ab0fb4bf6168a"
  }, {
    "url": "pdf.worker.min.mjs",
    "revision": "0215f8849a487a26faaf9c4a067a79d3"
  }, {
    "url": "index.html",
    "revision": "fa129f88769eedd0abac4975d0fb0170"
  }, {
    "url": "icon.svg",
    "revision": "2c8a5fc75b3412afba804ea535823ac0"
  }, {
    "url": "apple-touch-icon.png",
    "revision": "09c63428937000b1034043d75eaef844"
  }, {
    "url": "assets/workbox-window.prod.es5-zd_v-k4h.js",
    "revision": null
  }, {
    "url": "assets/index-BvUcH3Qi.css",
    "revision": null
  }, {
    "url": "assets/index-B1SqC2Ru.js",
    "revision": null
  }, {
    "url": "assets/aistudio/ui_9b0e85d4.js",
    "revision": null
  }, {
    "url": "assets/aistudio/settings_3afe69e8.js",
    "revision": null
  }, {
    "url": "assets/aistudio/nav_3d2f6c09.js",
    "revision": null
  }, {
    "url": "assets/aistudio/main_a0741f6d.js",
    "revision": null
  }, {
    "url": "assets/aistudio/index_dc95b338.html",
    "revision": null
  }, {
    "url": "assets/aistudio/home_37fdd607.js",
    "revision": null
  }, {
    "url": "assets/aistudio/db_54156656.js",
    "revision": null
  }, {
    "url": "assets/aistudio/app_94dee02b.css",
    "revision": null
  }, {
    "url": "assets/aistudio/Slate-mono_7a5d0878.html",
    "revision": null
  }, {
    "url": "apple-touch-icon.png",
    "revision": "09c63428937000b1034043d75eaef844"
  }, {
    "url": "icon.svg",
    "revision": "2c8a5fc75b3412afba804ea535823ac0"
  }, {
    "url": "pdf.worker.min.mjs",
    "revision": "0215f8849a487a26faaf9c4a067a79d3"
  }, {
    "url": "pwa-192x192.png",
    "revision": "f2dcceb7f357c326573ab0fb4bf6168a"
  }, {
    "url": "pwa-512x512.png",
    "revision": "aa93f3d79ce89aafe4c9e570b1fd486a"
  }, {
    "url": "pwa-maskable-512x512.png",
    "revision": "3872b37fd0e1e9764127d86c6b010b0b"
  }, {
    "url": "manifest.webmanifest",
    "revision": "3b7b943803f3f8e6d479abee30682272"
  }], {});
  workbox.cleanupOutdatedCaches();
  workbox.registerRoute(new workbox.NavigationRoute(workbox.createHandlerBoundToURL("index.html")));

}));
