import { Link } from 'react-router-dom';
import Photo from './Photo';
import { formatDate } from '../../lib/format';

export default function PostCard({ post }) {
  return (
    <article className="group flex flex-col">
      <Link to={`/blog/${post.slug}`} className="block aspect-[3/2] overflow-hidden bg-sand">
        {post.cover && <Photo sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw" photo={post.cover} className="h-full w-full object-cover transition duration-1000 group-hover:scale-105" />}
      </Link>
      <div className="flex flex-1 flex-col pt-6">
        <p className="eyebrow">{[formatDate(post.publishedAt), post.tags?.[0]].filter(Boolean).join(' · ')}</p>
        <h3 className="mt-3 font-display text-2xl leading-snug">
          <Link to={`/blog/${post.slug}`} className="hover:text-gold">{post.title}</Link>
        </h3>
        {post.excerpt && <p className="mt-3 line-clamp-3 font-light leading-7 text-ink/70">{post.excerpt}</p>}
        <Link to={`/blog/${post.slug}`} className="mt-5 text-xs uppercase tracking-[0.25em] text-gold hover:text-ink">Read more</Link>
      </div>
    </article>
  );
}
