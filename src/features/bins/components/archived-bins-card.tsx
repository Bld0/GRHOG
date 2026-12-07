'use client';

import { useEffect, useState } from 'react';
import { toast } from 'sonner';

import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle
} from '@/components/ui/card';
import { ArchivedBin, getArchivedBins, restoreBin } from '@/lib/api';

/**
 * Устгагдсан савнууд. Устгасан binId-аас ирсэн telemetry хэрэглэгддэггүй тул
 * тэр ID-г дахин ашигласан шинэ сав зөвхөн энд харагдана — сэргээвэл
 * үндсэн жагсаалтад орж, засаж ашиглах боломжтой болно.
 */
export function ArchivedBinsCard({ onRestored }: { onRestored: () => void }) {
  const [bins, setBins] = useState<ArchivedBin[]>([]);
  const [restoringId, setRestoringId] = useState<number | null>(null);

  const load = () =>
    getArchivedBins()
      .then(setBins)
      .catch(() => setBins([]));

  useEffect(() => {
    load();
  }, []);

  const restore = async (bin: ArchivedBin) => {
    setRestoringId(bin.id);
    try {
      await restoreBin(bin.id);
      toast.success(`${bin.binId} сэргээгдлээ`);
      await load();
      onRestored();
    } catch {
      toast.error('Сэргээхэд алдаа гарлаа');
    } finally {
      setRestoringId(null);
    }
  };

  if (bins.length === 0) return null;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Устгагдсан савнууд</CardTitle>
        <CardDescription>
          {bins.length} сав • Эдгээрээс ирсэн мэдээлэл хадгалагдахгүй.
          Сэргээвэл дээрх жагсаалтад орно.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className='overflow-x-auto'>
          <table className='w-full text-sm'>
            <thead className='text-muted-foreground text-left'>
              <tr>
                <th className='py-2 pr-4 font-medium'>ID</th>
                <th className='py-2 pr-4 font-medium'>Нэр</th>
                <th className='py-2 pr-4 font-medium'>Хороо / Байршил</th>
                <th className='py-2 pr-4 font-medium'>Устгасан</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {bins.map((bin) => (
                <tr key={bin.id} className='border-t'>
                  <td className='py-2 pr-4 font-mono'>{bin.binId}</td>
                  <td className='py-2 pr-4'>{bin.binName ?? '—'}</td>
                  <td className='py-2 pr-4'>
                    {bin.khoroo != null ? `${bin.khoroo} Хороо` : 'Тодорхойгүй'}
                    {bin.location ? `, ${bin.location}` : ''}
                  </td>
                  <td className='py-2 pr-4'>
                    {new Date(bin.deletedAt).toLocaleString('mn-MN', {
                      hour12: false
                    })}
                  </td>
                  <td className='py-2 text-right'>
                    <Button
                      size='sm'
                      variant='outline'
                      disabled={restoringId === bin.id}
                      onClick={() => restore(bin)}
                    >
                      {restoringId === bin.id ? 'Сэргээж байна...' : 'Сэргээх'}
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}
