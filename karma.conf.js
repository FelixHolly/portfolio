// ChromeHeadlessWebGL runs headless Chrome with software WebGL (SwiftShader), which the gallery
// scene specs need because they create a WebGLRenderer.
module.exports = function (config) {
  config.set({
    basePath: "",
    frameworks: ["jasmine", "@angular-devkit/build-angular"],
    plugins: [
      require("karma-jasmine"),
      require("karma-chrome-launcher"),
      require("karma-jasmine-html-reporter"),
      require("karma-coverage"),
      require("@angular-devkit/build-angular/plugins/karma"),
    ],
    client: {
      jasmine: {},
      clearContext: false, // leave Jasmine Spec Runner output visible in browser
    },
    jasmineHtmlReporter: {
      suppressAll: true, // removes the duplicated traces
    },
    coverageReporter: {
      dir: require("path").join(__dirname, "./coverage/portfolio"),
      subdir: ".",
      reporters: [{ type: "html" }, { type: "text-summary" }],
    },
    reporters: ["progress", "kjhtml"],
    browsers: ["Chrome"],
    customLaunchers: {
      ChromeHeadlessWebGL: {
        base: "ChromeHeadless",
        flags: [
          "--use-gl=angle",
          "--use-angle=swiftshader",
          "--enable-unsafe-swiftshader",
          "--no-sandbox",
          // Chrome ignores history.pushState and replaceState calls beyond 200 in 10 seconds. The
          // gallery specs exceed that, and a dropped call leaves a URL hash behind for later specs.
          "--disable-ipc-flooding-protection",
        ],
      },
    },
    restartOnFileChange: true,
  });
};
