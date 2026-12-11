// Startup file for cPanel "Setup Node.js App" (Phusion Passenger loads apps with require()).
// The server itself is an ES module, so load it with a dynamic import.
import("./dist/index.js").catch((err) => {
  console.error(err);
  process.exit(1);
});
