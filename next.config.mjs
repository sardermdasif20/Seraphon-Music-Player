/** @type {import('next').NextConfig} */
const config = {
  output: 'export',
  images: { unoptimized: true },
  trailingSlash: true,
  poweredByHeader: false,
  devIndicators: false,
  experimental: { cpus: 3 },
};
export default config;
