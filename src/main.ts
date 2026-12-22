import "./style.css";
import { host } from "./host";
import { phone } from "./phone";
if (
  location.pathname === "/" &&
  ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname)
)
  host();
else phone();
