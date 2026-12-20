import { MetadataRoute } from "next";
import { modelsData } from "@/data/models";
import { companies } from "@/data/companies";
import { datasetRevision } from "@/data/revision";
import { compareSlug, publishedComparisons } from "@/lib/seo";
import { bestSlug, buildBestAnswers } from "@/lib/best";
import { buildSpecialistBoards } from "@/lib/specialist";
import { buildAlternatives, hasAlternatives } from "@/lib/alternatives";
import { SITE_URL } from "@/lib/site";

export default function sitemap(): MetadataRoute.Sitemap {
  const baseUrl = SITE_URL;
  // Content-based freshness: the last real data revision - never build time.
  const revisedAt = new Date(`${datasetRevision.revisedAt}T00:00:00Z`);
  const now = new Date();

  // 1a. Primary hub pages. Every one of these renders the dataset (prices,
  //     scores, licences, context), so the dataset revision is a truthful
  //     last-modified date for them.
  const dataRoutes: MetadataRoute.Sitemap = [
    {
      url: baseUrl,
      lastModified: revisedAt,
      changeFrequency: "daily",
      priority: 1.0,
    },
    {
      url: `${baseUrl}/best`,
      lastModified: revisedAt,
      changeFrequency: "daily",
      priority: 0.9,
    },
    {
      url: `${baseUrl}/score`,
      lastModified: revisedAt,
      changeFrequency: "daily",
      priority: 0.9,
    },
    {
      url: `${baseUrl}/irt`,
      lastModified: revisedAt,
      changeFrequency: "weekly",
      priority: 0.7,
    },
    {
      url: `${baseUrl}/compare`,
      lastModified: revisedAt,
      changeFrequency: "daily",
      priority: 0.9,
    },
    {
      url: `${baseUrl}/companies`,
      lastModified: revisedAt,
      changeFrequency: "daily",
      priority: 0.9,
    },
    {
      url: `${baseUrl}/timeline`,
      lastModified: revisedAt,
      changeFrequency: "weekly",
      priority: 0.8,
    },
    {
      url: `${baseUrl}/open-source`,
      lastModified: revisedAt,
      changeFrequency: "weekly",
      priority: 0.6,
    },
    {
      url: `${baseUrl}/flagships`,
      lastModified: revisedAt,
      changeFrequency: "daily",
      priority: 0.8,
    },
    {
      url: `${baseUrl}/pricing`,
      lastModified: revisedAt,
      changeFrequency: "daily",
      priority: 0.8,
    },
    {
      url: `${baseUrl}/context`,
      lastModified: revisedAt,
      changeFrequency: "weekly",
      priority: 0.7,
    },
    {
      url: `${baseUrl}/licenses`,
      lastModified: revisedAt,
      changeFrequency: "monthly",
      priority: 0.6,
    },
    {
      url: `${baseUrl}/modalities`,
      lastModified: revisedAt,
      changeFrequency: "weekly",
      priority: 0.6,
    },
    {
      url: `${baseUrl}/retired`,
      lastModified: revisedAt,
      changeFrequency: "monthly",
      priority: 0.4,
    },
    {
      url: `${baseUrl}/changelog`,
      lastModified: revisedAt,
      changeFrequency: "weekly",
      priority: 0.6,
    },
  ];

  // 1b. Prose pages: method, policy and the project itself. Their words change
  //     when the project changes, not when the dataset does, so they carry no
  //     lastModified at all. Stamping them with the dataset revision told a
  //     crawler that eleven static pages changed on every data edit, which is
  //     how a sitemap teaches Google to discount lastmod for the whole file.
  const proseRoutes: MetadataRoute.Sitemap = (
    [
      ["/trust", "monthly", 0.7],
      ["/docs", "weekly", 0.7],
      ["/cli", "monthly", 0.6],
      ["/methodology", "monthly", 0.6],
      ["/verify", "monthly", 0.5],
      ["/about", "monthly", 0.7],
      ["/why", "monthly", 0.3],
      ["/contact", "monthly", 0.6],
      ["/privacy", "yearly", 0.4],
      ["/terms", "yearly", 0.4],
      ["/editorial-policy", "monthly", 0.5],
    ] as const
  ).map(([path, changeFrequency, priority]) => ({
    url: `${baseUrl}${path}`,
    changeFrequency,
    priority,
  }));

  // 2. Canonical Dedicated Model Specification Pages (every tracked model)
  //    lastModified is the LATER of release and last source verification, not
  //    the release date alone. 64 of 65 records were re-verified after release;
  //    reporting the release date told Google "unchanged since launch" and cost
  //    these pages recrawl priority.
  const modelRoutes: MetadataRoute.Sitemap = modelsData.map((model) => {
    const isSotaOrFlagship =
      /flagship/i.test(model.statusBadge) ||
      /sota/i.test(model.statusBadge) ||
      /newest/i.test(model.statusBadge);

    const released = new Date(model.releaseDate);
    const verified = new Date(model.lastVerifiedAt);
    const lastModified =
      !isNaN(verified.getTime()) && verified > released ? verified : released;

    return {
      url: `${baseUrl}/models/${model.id}`,
      lastModified,
      changeFrequency: "weekly",
      priority: isSotaOrFlagship ? 0.9 : 0.8,
    };
  });

  // 3. Laboratory Profile Pages (one per tracked lab)
  const labRoutes: MetadataRoute.Sitemap = Object.keys(companies).map(
    (companyId) => {
      const owned = modelsData.filter((m) => m.companyId === companyId);
      const newest = owned
        .slice()
        .sort((a, b) => b.releaseDate.localeCompare(a.releaseDate))[0];
      // Same rule as model pages: a lab profile changes when any of its records
      // was last verified, which is usually later than the newest release.
      const newestVerified = owned.reduce((latest, m) => {
        const d = new Date(m.lastVerifiedAt);
        return !isNaN(d.getTime()) && d > latest ? d : latest;
      }, new Date(0));
      const released = newest ? new Date(newest.releaseDate) : now;
      const lastModified =
        newestVerified.getTime() > 0 && newestVerified > released
          ? newestVerified
          : released;

      return {
        url: `${baseUrl}/companies/${companyId}`,
        lastModified,
        changeFrequency: "weekly",
        priority: 0.8,
      };
    },
  );

  // 4. Head-to-head comparison pages. Cross-lab pairs only, and the slug is
  //    canonicalised by sorted id so a-vs-b and b-vs-a are one URL, not two.
  //    Only flagship pairs that both have independent results are listed. The rest stay reachable and
  //    canonical, but advertising hundreds of near-identical tables on a young
  //    subdomain pushes Google toward "Discovered - currently not indexed".
  // Only the 12 newest flagships are paired: those are the comparisons people
  // actually search for, and a short list gets crawled where a long one stalls.
  // The same rule is exported so a comparison page can tell whether it is one of
  // these, and keep every other pairing out of the index.
  const compareRoutes: MetadataRoute.Sitemap = publishedComparisons(modelsData).map(({ a, b }) => ({
    url: `${baseUrl}/compare/${compareSlug(a.id, b.id)}`,
    lastModified: revisedAt,
    changeFrequency: "weekly",
    priority: 0.7,
  }));

  // 5a. Data stories: the pages most likely to be linked to and cited.
  const insightRoutes: MetadataRoute.Sitemap = [
    "/insights",
    "/insights/lab-claims-vs-independent",
    "/insights/cost-of-intelligence",
  ].map((path) => ({
    url: `${baseUrl}${path}`,
    lastModified: revisedAt,
    changeFrequency: "weekly" as const,
    priority: path === "/insights" ? 0.7 : 0.8,
  }));

  // 5. One page per best-by-task question: each targets its own search intent
  //    ("best AI model for coding", "cheapest AI model API", ...).
  const bestRoutes: MetadataRoute.Sitemap = buildBestAnswers().map(
    (answer) => ({
      url: `${baseUrl}/best/${bestSlug(answer.id)}`,
      lastModified: revisedAt,
      changeFrequency: "daily",
      priority: 0.85,
    }),
  );

  // 5b. Specialist boards (voice, video, decision models): one evaluator board
  //     per non-text model family, with the same freshness as the task pages.
  const specialistRoutes: MetadataRoute.Sitemap = buildSpecialistBoards().map(
    (board) => ({
      url: `${baseUrl}${board.path}`,
      lastModified: revisedAt,
      changeFrequency: "daily",
      priority: 0.85,
    }),
  );

  // 6. Alternatives pages ("X alternatives"): advertised for flagship models
  //    with at least three real options. The rest of the route stays indexable
  //    but unlisted - one page per model answers a real query, so it is not
  //    noindexed the way the combinatorial /compare pairing is; it just is not
  //    worth spending crawl on until the subdomain has any.
  const alternativeRoutes: MetadataRoute.Sitemap = modelsData
    .filter(
      (m) =>
        m.isCompanyFlagship &&
        hasAlternatives(m) &&
        (buildAlternatives(m)?.total ?? 0) >= 3,
    )
    .map((m) => ({
      url: `${baseUrl}/alternatives/${m.id}`,
      lastModified: revisedAt,
      changeFrequency: "weekly" as const,
      priority: 0.7,
    }));

  // 7. Machine-readable & agent discovery feeds (/llms.txt, /llms-full.txt,
  // /rss.xml, /feed.json) are intentionally NOT listed here. A sitemap must
  // advertise canonical HTML pages you want indexed; feeding plain-text and
  // JSON endpoints into it spends this subdomain's crawl budget on documents
  // Google will never rank, which is a direct cause of "Discovered - currently
  // not indexed" on the pages that do matter. They stay discoverable through
  // robots.txt, llms.txt, and the page footers.

  return [
    ...dataRoutes,
    ...proseRoutes,
    ...insightRoutes,
    ...bestRoutes,
    ...specialistRoutes,
    ...labRoutes,
    ...modelRoutes,
    ...alternativeRoutes,
    ...compareRoutes,
  ];
}
