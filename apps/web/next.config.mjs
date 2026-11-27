/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Only the shared types/validation package is imported here; SQLite lives in
  // the worker process, so no native modules ever reach this bundle.
  transpilePackages: ['@animora/core'],
};

export default nextConfig;
