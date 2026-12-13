import type { NextConfig } from 'next'

const config: NextConfig = {
  poweredByHeader: false,
  output: 'standalone',
  serverExternalPackages: ['sharp', 'undici', 'postgres', '@aws-sdk/client-s3']
}

export default config
