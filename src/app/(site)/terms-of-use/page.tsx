import { redirectToPolicyPage } from '@/lib/policy-redirect'

export const dynamic = 'force-dynamic'

export default async function TermsOfUseRedirectPage() {
  await redirectToPolicyPage('terms-of-use')
}
