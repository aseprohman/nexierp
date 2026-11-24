import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Hasilkan .next/standalone untuk deployment container (deploy.sh server)
  output: "standalone",
};

export default nextConfig;
