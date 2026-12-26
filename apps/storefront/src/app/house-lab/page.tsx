import { notFound } from 'next/navigation';
import { Lab } from './lab';

/** The garment studio: one shirt on a plain ground. Only on a developer's machine; tools/house/pictures.mjs takes the shop's pictures here. */
export default function LabPage() {
  if (process.env.NODE_ENV === 'production') notFound();
  return <Lab />;
}
