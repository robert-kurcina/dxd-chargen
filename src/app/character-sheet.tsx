'use client';
import Image from 'next/image';
import { PlaceHolderImages } from '@/lib/placeholder-images';
import { Icons } from '@/components/icons';
import type { CharacterSheetData } from '@/lib/character-sheet-projection';

const HistorySection = ({ title, content }: { title: string; content: string }) => (
  <p className="text-sm">
    <span className="font-bold">{title};</span> {content}
  </p>
);

export default function CharacterSheet({ characterData }: { characterData: CharacterSheetData }) {
  const portrait = PlaceHolderImages.find((img) => img.id === 'character-portrait');
  const star = PlaceHolderImages.find((img) => img.id === 'star-icon');
  const affinity = PlaceHolderImages.find((img) => img.id === 'affinity-icon');
  const affinityIndex = characterData.attributes.findIndex((attribute) => attribute.name === characterData.affinityAttribute);

  return (
    <div
      className="text-black p-4 md:p-8 font-sans bg-cover bg-center max-w-[960px] mx-auto print:max-w-none print:p-0 print:bg-none"
      style={{ backgroundImage: `url(https://images.unsplash.com/photo-1579281783472-3b13411b415f?crop=entropy&cs=tinysrgb&fit=max&fm=jpg&ixid=M3w3NDE5ODJ8MHwxfHNlYXJjaHwxfHxwYXJjaG1lbnQlMjBiYWNrZ3JvdW5kfGVufDB8fHx8MTcxNDcwODc5N3ww&ixlib=rb-4.1.0&q=80&w=1080)` }}
    >
      <div className="border border-gray-300 p-4 bg-white shadow-lg print:border-0 print:shadow-none">
        <header className="flex flex-col md:flex-row justify-between items-start mb-4 gap-4">
          <div className="w-full md:w-2/3">
            <p className="text-lg text-gray-500 mb-1 text-[18px]">Name</p>
            <div className="border-2 border-transparent h-12 mb-4 pl-[10px]">
              <p className="text-2xl font-bold">{characterData.name}</p>
              <p className="text-sm text-[14px]">[{characterData.properName}]</p>
            </div>
            <p className="text-lg text-gray-500 mb-1 text-[18px]">Details</p>
            <div className="text-sm text-[14px] pl-[10px]">
              <p>{characterData.details.environ}</p>
              <p>{characterData.details.species}</p>
              <p>{characterData.details.bio}</p>
              <p>{characterData.details.physique}</p>
            </div>
          </div>
          <div className="w-full md:w-1/3">
            <div className="border-4 border-black bg-gray-200 h-60 md:h-auto md:aspect-[960/810] flex items-center justify-center">
              {portrait ? (
                <Image
                  src={portrait.imageUrl}
                  alt={portrait.description}
                  width={960}
                  height={810}
                  className="object-cover w-full h-full"
                  data-ai-hint={portrait.imageHint}
                />
              ) : (
                <div className="w-full h-full bg-gray-200" />
              )}
            </div>
          </div>
        </header>

        <section className="mb-4">
          <h2 className="font-bold mb-2 text-lg text-[18px]">PML</h2>
          <div className="border border-gray-300 p-2 flex items-center justify-end">
            <div className="flex items-center space-x-1 md:space-x-2 text-gray-700 text-sm">
              {Array.from({ length: 20 }, (_, i) => (
                <span
                  key={i}
                  className="relative flex items-center justify-center border border-gray-400 rounded-full h-6 w-6 md:h-8 md:w-8"
                >
                  {characterData.pml === i + 1 && star && (
                     <Image
                      src={star.imageUrl}
                      alt={star.description}
                      width={40}
                      height={38}
                      className="absolute w-full h-full scale-125"
                    />
                  )}
                   <span className="relative">{i + 1}</span>
                </span>
              ))}
            </div>
          </div>
        </section>

        <section className="relative mb-4">
          <h2 className="font-bold mb-1 text-lg text-[18px]">Attributes</h2>
          {affinity && affinityIndex >= 0 && (
            <Image
              src={affinity.imageUrl}
              alt={affinity.description}
              width={40}
              height={38}
              className="absolute h-10 w-10 z-10"
              style={{ top: '-0.5rem', left: `calc(100% * ${affinityIndex + 0.5} / 12 - 1.25rem)` }}
            />
          )}
          <div className="relative border border-gray-300">
            <div>
              <div className="grid grid-cols-12">
                {characterData.attributes.map((attr:any) => (
                  <div
                    key={attr.name}
                    className="text-center font-sans text-gray-500 flex flex-col justify-end items-center bg-white"
                  >
                    {attr.name}
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-12 border-t-2 border-gray-400">
                {characterData.attributes.map((attr:any, i:number) => (
                  <div
                    key={i}
                    className="h-10 flex items-center justify-center font-bold text-3xl border-r border-gray-300 text-[1.875rem]"
                  >
                    {attr.value}
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-12 border-t border-gray-300 bg-gray-50">
                {characterData.attributes.map((attr:any, i:number) => (
                  <div
                    key={i}
                    className="flex items-center justify-center text-sm border-r border-gray-300 h-[1.5rem]"
                  >
                    {attr.modifier}
                  </div>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-12 text-center text-sm font-bold text-white">
              <div className="col-span-3 bg-red-600 p-1">COMBAT</div>
              <div className="col-span-4 bg-blue-500 p-1">PSYCHOLOGICAL</div>
              <div className="col-span-4 bg-green-500 p-1">PHYSICALS</div>
              <div className="col-span-1 bg-purple-500 p-1">MAGIC</div>
            </div>
            {/* Vertical dividers */}
            <div className="absolute top-0 bottom-0 left-[calc(100%*3/12)] w-0.5 bg-black" />
            <div className="absolute top-0 bottom-0 left-[calc(100%*7/12)] w-0.5 bg-black" />
            <div className="absolute top-0 bottom-0 left-[calc(100%*11/12)] w-0.5 bg-black" />
          </div>
        </section>

        <section className="flex flex-col md:flex-row mb-4 gap-4">
          <div className="w-full">
            <h2 className="font-bold mb-2 text-lg text-[18px]">Background</h2>
            <div className="space-y-3">
              <div>
                <p className="text-lg text-gray-500 mb-1 text-[18px]">Profession</p>
                <div className="text-sm text-[14px] pl-[10px]">
                  {characterData.background.profession.map((line:string, i:number) => <p key={i}>{line}</p>)}
                </div>
              </div>
              <div>
                <p className="text-lg text-gray-500 mb-1 text-[18px]">Settlement</p>
                <div className="text-sm text-[14px] pl-[10px]">
                  {characterData.background.settlement.map((line:string, i:number) => <p key={i}>{line}</p>)}
                </div>
              </div>
              <div>
                <p className="text-lg text-gray-500 mb-1 text-[18px]">Religion</p>
                <div className="text-sm text-[14px] pl-[10px]">
                   {characterData.background.religion.map((line:string, i:number) => <p key={i}>{line}</p>)}
                </div>
              </div>
              <div>
                <p className="text-lg text-gray-500 mb-1 text-[18px]">Personality</p>
                <div className="text-sm text-[14px] pl-[10px]">
                  <p>{characterData.background.personality}</p>
                </div>
              </div>
              {characterData.background.desires && (
                <div>
                  <p className="text-lg text-gray-500 mb-1 text-[18px]">Desires</p>
                  <p className="text-sm text-[14px] pl-[10px]">{characterData.background.desires}</p>
                </div>
              )}
              <div>
                <p className="text-lg text-gray-500 mb-1 text-[18px]">Notable Features</p>
                <div className="text-sm text-[14px] pl-[10px]">
                  {characterData.background.notableFeatures.map((line:string, i:number) => <p key={i}>{line}</p>)}
                </div>
              </div>
            </div>
          </div>
          <div className="w-full flex flex-col">
            <h2 className="font-bold mb-2 text-lg text-[18px]">History & Notes</h2>
            <div className="border border-gray-300 p-2 flex-grow min-h-[240px] text-sm space-y-2 text-[14px] pl-[10px]">
              <HistorySection title="Equipment" content={characterData.history.equipment} />
              <HistorySection title="Weapons" content={characterData.history.weapons} />
              <HistorySection title="Armor" content={characterData.history.armor} />
              <HistorySection title="Magic Items" content={characterData.history.magicItems} />
              <HistorySection title="Spells" content={characterData.history.spells ?? ''} />
              <HistorySection title="Skills" content={characterData.history.skills} />
              <HistorySection title="Languages" content={characterData.history.languages} />
            </div>
          </div>
        </section>

        <section className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
          <div>
            <h3 className="font-bold mb-2 text-lg text-[18px]">Performance</h3>
            <div className="space-y-2 text-[14px]">
              {characterData.performance.map(({ name, value }:{name:string, value: number}) => (
                <div key={name} className="flex items-center gap-3 text-sm">
                  <div className="border border-gray-400 w-10 h-8 flex items-center justify-center shrink-0 font-bold">
                    {value}
                  </div>
                  <span>{name}</span>
                </div>
              ))}
            </div>
          </div>
          <div>
            <h3 className="font-bold mb-2 text-lg text-[18px]">Concerns</h3>
            <div className="space-y-2 text-[14px]">
              {characterData.concerns.map(({ name, value }:{name:string, value: number}) => (
                <div key={name} className="flex items-center gap-3 text-sm">
                  <div className="border border-gray-400 w-10 h-8 flex items-center justify-center shrink-0 font-bold">
                    {value}
                  </div>
                  <span>{name}</span>
                </div>
              ))}
            </div>
          </div>
          <div>
            <h3 className="font-bold mb-2 text-lg text-[18px]">Miscellaneous</h3>
            <div className="space-y-2 text-[14px]">
              {characterData.miscellaneous.map(({ name, value }:{name:string, value: number}) => (
                <div key={name} className="flex items-center gap-3 text-sm">
                  <div className="border border-gray-400 w-10 h-8 flex items-center justify-center shrink-0 font-bold">
                    {value}
                  </div>
                  <span>{name}</span>
                </div>
              ))}
            </div>
          </div>
          <div>
            <h3 className="font-bold mb-2 text-lg text-[18px]">Combat</h3>
            <div className="space-y-2 text-[14px]">
              {characterData.combat.map(({ name, value }:{name:string, value: string}) => (
                <div key={name} className="flex items-center gap-3 text-sm">
                  <div className="border border-gray-400 w-10 h-8 flex items-center justify-center shrink-0 font-bold">
                    {value}
                  </div>
                  <span>{name}</span>
                </div>
              ))}
            </div>
          </div>
        </section>
        {characterData.adjustments.length > 0 && (
          <ul className="mt-3 flex flex-wrap gap-3 text-sm" aria-label="Sheet adjustments">
            {characterData.adjustments.map(({ filename, label, source, signed, target, condition }, index) => (
              <li className="flex items-center gap-1" key={index} title={label}>
                {filename && <Image unoptimized src={`/api/data-assets/decals/${filename}`} alt="" width={20} height={20}
                  onError={event => { event.currentTarget.hidden = true; }} />}
                {target} {signed} ({source}{condition && `, ${condition}`})
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
