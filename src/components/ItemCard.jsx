import { CourseCard } from "./CourseCard.jsx";
import { RepoCard } from "./RepoCard.jsx";
import { StoryCard } from "./StoryCard.jsx";
import { VideoCard } from "./VideoCard.jsx";

/**
 * One card, whatever the section. Keeps the grid layouts honest: a repo always
 * looks like a repo and a video always looks like a video, on the homepage and
 * on its own page.
 */
export function ItemCard({ item, sectionId, isSaved, onToggleSaved, eager = false }) {
  const section = sectionId || item.section || item.category;
  if (section === "opensource") {
    return <RepoCard item={item} isSaved={isSaved} onToggleSaved={onToggleSaved} />;
  }
  if (section === "courses") {
    return <CourseCard item={item} isSaved={isSaved} onToggleSaved={onToggleSaved} />;
  }
  if (section === "videos") {
    return <VideoCard item={item} isSaved={isSaved} onToggleSaved={onToggleSaved} eager={eager} />;
  }
  return (
    <StoryCard
      item={{ ...item, section }}
      sectionId={section}
      isSaved={isSaved}
      onToggleSaved={onToggleSaved}
      eager={eager}
    />
  );
}

/** Grid that suits the card type: wider for text cards, 3-up for repos/courses. */
export function itemGridClass(sectionId) {
  if (sectionId === "opensource" || sectionId === "courses") {
    return "grid grid-cols-1 gap-x-5 gap-y-6 sm:grid-cols-2 xl:grid-cols-3";
  }
  if (sectionId === "videos") {
    return "grid grid-cols-1 gap-x-6 gap-y-8 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4";
  }
  return "grid grid-cols-1 gap-x-6 gap-y-8 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4";
}
