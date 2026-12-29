import { PlaidOAuthResume } from "./resume";

export const metadata = { title: "Finishing bank connection" };

/** Banks that use OAuth send the user here after they log in on the bank's own site. */
export default function PlaidOAuthPage() {
  return <PlaidOAuthResume />;
}
