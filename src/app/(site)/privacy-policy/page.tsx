import { redirectToPolicyPage } from '@/lib/policy-redirect'

export const dynamic = 'force-dynamic'

export default async function PrivacyPolicyRedirectPage() {
  await redirectToPolicyPage('privacy-policy')
}
