import { redirectToPolicyPage } from '@/lib/policy-redirect'

export const dynamic = 'force-dynamic'

export default async function PaymentPolicyRedirectPage() {
  await redirectToPolicyPage('payment-policy')
}
