import { redirectToPolicyPage } from '@/lib/policy-redirect'

export const dynamic = 'force-dynamic'

export default async function WebsiteInfoRedirectPage() {
  await redirectToPolicyPage('website-info')
}
