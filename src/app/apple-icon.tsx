import { ImageResponse } from "next/og";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

/** Home-screen icon for iPhone/iPad: the wallet + coin mark drawn with plain shapes. */
export default function AppleIcon() {
  return new ImageResponse(
    (
      <div style={{ width: 180, height: 180, background: "#FFF1E6", display: "flex", position: "relative" }}>
        <div style={{ position: "absolute", left: 87, top: 28, width: 51, height: 51, borderRadius: 51, background: "#FFC75F" }} />
        <div style={{ position: "absolute", left: 28, top: 73, width: 124, height: 79, borderRadius: 22, background: "#E8532F" }} />
        <div style={{ position: "absolute", left: 107, top: 98, width: 45, height: 28, borderRadius: 11, background: "#FF8A65" }} />
        <div style={{ position: "absolute", left: 117, top: 106, width: 13, height: 13, borderRadius: 13, background: "#FFF4EC" }} />
      </div>
    ),
    size,
  );
}
