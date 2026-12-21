import { useSite } from '../components/site/SiteContext';
import SectionTitle from '../components/site/SectionTitle';
import EnquiryForm from '../components/site/EnquiryForm';

export default function ContactPage() {
  const { settings: s } = useSite();
  return (
    <section className="px-6 pb-24 pt-40">
      <SectionTitle eyebrow="Contact" title="Tell Us Your Dream">
        Please fill in the form and let's make your dream a reality. We usually reply within a day.
      </SectionTitle>
      <div className="mx-auto grid max-w-6xl gap-16 lg:grid-cols-[1fr_2fr]">
        <aside className="space-y-8 font-light">
          {s.phone && <div><p className="eyebrow mb-2">Call</p><a className="text-lg hover:text-gold" href={`tel:${s.phone.replace(/\s/g, '')}`}>{s.phone}</a></div>}
          {s.whatsapp && <div><p className="eyebrow mb-2">WhatsApp</p><a className="text-lg hover:text-gold" href={`https://wa.me/${s.whatsapp.replace(/\D/g, '')}`} target="_blank" rel="noopener noreferrer">Chat with us</a></div>}
          {s.email && <div><p className="eyebrow mb-2">Email</p><a className="text-lg hover:text-gold" href={`mailto:${s.email}`}>{s.email}</a></div>}
          {s.location && <div><p className="eyebrow mb-2">Studio</p><p className="text-lg">{s.location}</p></div>}
        </aside>
        <EnquiryForm />
      </div>
    </section>
  );
}
