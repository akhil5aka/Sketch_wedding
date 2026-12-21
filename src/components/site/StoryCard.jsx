import { Link } from 'react-router-dom';
import Photo from './Photo';

export default function StoryCard({ story }) {
  return (
    <Link to={`/story/${story.slug}`} className="group block">
      <div className="aspect-[4/5] overflow-hidden bg-sand">
        {story.cover && <Photo sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw" photo={story.cover} className="h-full w-full object-cover transition duration-1000 group-hover:scale-105" />}
      </div>
      <div className="pt-6 text-center">
        <h3 className="font-display text-2xl uppercase tracking-[0.15em] transition-colors group-hover:text-gold">{story.couple}</h3>
        {story.location && <p className="mt-2 text-xs uppercase tracking-[0.25em] text-ink/50">Destination : {story.location}</p>}
      </div>
    </Link>
  );
}
