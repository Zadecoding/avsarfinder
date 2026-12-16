import { ImageResponse } from "next/og";

export const alt = "AvsarFinder — Find the best avsar for you";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "72px 84px",
          background:
            "linear-gradient(135deg, #050d1a 0%, #0b192c 55%, #143668 100%)",
          color: "#ffffff",
          fontFamily: "sans-serif",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: "16px",
          }}
        >
          <div
            style={{
              width: "52px",
              height: "52px",
              borderRadius: "14px",
              background: "#1d7fe8",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: "30px",
              fontWeight: 800,
              color: "#ffffff",
            }}
          >
            A
          </div>
          <div style={{ fontSize: "34px", fontWeight: 800, letterSpacing: "-0.02em" }}>
            Avsarfinder
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: "18px" }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              alignSelf: "flex-start",
              padding: "10px 22px",
              borderRadius: "999px",
              background: "rgba(56, 189, 248, 0.16)",
              border: "1px solid rgba(56, 189, 248, 0.38)",
              color: "#bae6fd",
              fontSize: "24px",
              fontWeight: 600,
            }}
          >
            Find the best avsar for you
          </div>
          <div
            style={{
              fontSize: "62px",
              fontWeight: 800,
              lineHeight: 1.12,
              letterSpacing: "-0.03em",
              maxWidth: "960px",
            }}
          >
            Discover Verified Government Avsars Across India
          </div>
        </div>

        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            borderTop: "1px solid rgba(255,255,255,0.16)",
            paddingTop: "24px",
            fontSize: "22px",
            color: "#cbd5e1",
          }}
        >
          <div>Jobs · Schemes · Scholarships · Fellowships · Apprenticeships</div>
          <div style={{ color: "#7dd3fc", fontWeight: 700 }}>28 States & 8 UTs</div>
        </div>
      </div>
    ),
    { ...size }
  );
}
