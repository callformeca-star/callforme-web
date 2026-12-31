import type { MetadataRoute } from "next";

// 홈 화면에 추가했을 때의 이름, 아이콘, 첫 화면
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "CallForMe",
    short_name: "CallForMe",
    description: "한국어로 부탁하면 AI가 영어로 전화해요.",
    lang: "ko",
    start_url: "/?from=app",
    scope: "/",
    display: "standalone",
    background_color: "#ffdf8f",
    theme_color: "#ffdf8f",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-maskable.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
