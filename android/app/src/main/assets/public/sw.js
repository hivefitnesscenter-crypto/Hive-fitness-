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
    "url": "index.html",
    "revision": "943912fa49e1deb4348a7345a6aefd86"
  }, {
    "url": "assets/workbox-window.prod.es5-Bd17z0YL.js",
    "revision": null
  }, {
    "url": "assets/index-Dnf4TxJQ.css",
    "revision": null
  }, {
    "url": "assets/index-CgwwFw3-.js",
    "revision": null
  }, {
    "url": "apple-touch-icon.png",
    "revision": "b917e0c3caf7393c0b39036e828cb356"
  }, {
    "url": "favicon.ico",
    "revision": "042100b3fadc0013170fa9d6953024d8"
  }, {
    "url": "icon.svg",
    "revision": "ba8aa703070029c59c0d732cb1fa60eb"
  }, {
    "url": "pwa-192x192.png",
    "revision": "7a0eab78a12ff721b78da6157c07d125"
  }, {
    "url": "pwa-512x512.png",
    "revision": "0aa9deed036a1b110e3576ce7844b0dd"
  }, {
    "url": "pwa-maskable-512x512.png",
    "revision": "81a3b8c3502ae630f2b7261aa129e066"
  }, {
    "url": "assets/aistudio/file_000000005b288211b5eb6064a6ce2df2_432f9646.png",
    "revision": "b4c370836d0c616bc20be17c0172ec8d"
  }, {
    "url": "manifest.webmanifest",
    "revision": "9991d70c7fc1e204d6610f7f0e662c3a"
  }], {});
  workbox.cleanupOutdatedCaches();
  workbox.registerRoute(new workbox.NavigationRoute(workbox.createHandlerBoundToURL("/index.html"), {
    denylist: [/^\/api\//]
  }));

}));
