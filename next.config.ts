import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  devIndicators: false, // keep the dev badge off the demo screen
  // Scope's modules draw the whole app in one pass and keep their own state outside React;
  // Strict Mode's double render would run that pass twice.
  reactStrictMode: false,
}

export default nextConfig
