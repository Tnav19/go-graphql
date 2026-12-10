import type { NextConfig } from "next";

const config: NextConfig = {
  async rewrites() {
    const api = process.env.COURTFLOW_API ?? "http://127.0.0.1:18080";
    return [{ source: "/api/graphql", destination: api + "/graphql" }];
  },
};

export default config;
