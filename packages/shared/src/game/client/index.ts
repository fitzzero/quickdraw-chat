// The client-side netcode, shared by the web page and the bench bots: the
// local predictor, the remote interpolators, the world clock and its
// playback delay, the food, the transport a wire implements and the checks
// it runs on what it reads, and GameClientCore, which drives them all for a
// shell.
export * from "./core.js";
export * from "./food.js";
export * from "./guards.js";
export * from "./interpolation.js";
export * from "./playback-delay.js";
export * from "./prediction.js";
export * from "./transport.js";
export * from "./world-clock.js";
