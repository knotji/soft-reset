import Reset from "@/components/Reset";
import { siteName, siteSearch, siteUrl, studio } from "@/lib/site";

// Tells search engines the site's name in their own words. A "web application" entry would need ratings, and there are none to give.
const about = {
  "@context": "https://schema.org",
  "@type": "WebSite",
  name: siteName,
  url: siteUrl,
  description: siteSearch,
  inLanguage: "th",
  image: `${siteUrl}/preview.jpg`,
  publisher: { "@type": "Organization", name: studio.name, url: studio.url }
};

export default function Home() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(about).replace(/</g, "\\u003c") }} />
      <Reset />
    </>
  );
}
