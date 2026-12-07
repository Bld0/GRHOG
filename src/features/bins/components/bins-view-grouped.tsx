'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  IconAlertTriangle,
  IconBatteryOff,
  IconDownload,
  IconSearch,
  IconTrash,
  IconX
} from '@tabler/icons-react';

import { Button } from '@/components/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle
} from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue
} from '@/components/ui/select';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ActiveFilters } from '@/components/ui/active-filters';
import { useTableFilters } from '@/components/ui/table-header-filter';
import { TablePagination } from '@/components/ui/table-pagination';
import PageContainer from '@/components/layout/page-container';
import { useGroupedBins } from '@/hooks/use-api-data';
import { useBinSummary } from '@/hooks/use-bin-stats';
import { PaginationParams } from '@/hooks/use-pagination';
import { useRolePermissions } from '@/hooks/use-role-permissions';
import { buildFilterSearch } from '@/lib/table-filter-query';
import { downloadXlsx } from '@/lib/export-xlsx';
import type { ActiveFilter } from '@/components/ui/table-filter/filter-model';

import AllBinsMap from '@/features/overview/components/all-bins-map';

import { ArchivedBinsCard } from './archived-bins-card';
import { BinDeleteDialog } from './bin-delete-dialog';
import { BinsGroupedStats } from './bins-grouped-stats';
import { BinsGroupedTable } from './bins-grouped-table';

/**
 * Түргэн шүүлтүүрүүд. Босго нь backend-ийн `getBinSummary`-тай ижил
 * (дүүрсэн ≥100%, цэнэг бага <20%) — дээрх картын тоотой таарна. Энгийн
 * баганын шүүлтүүр шиг `activeFilters`-д орох тул Excel экспорт ч дагана.
 */
const QUICK_FILTERS = [
  {
    title: 'Дүүрсэн',
    Icon: IconTrash,
    summaryKey: 'full',
    filter: {
      id: 'quick-full',
      field: 'storageLevelPercent',
      operator: 'greater_than',
      value: '99.99',
      label: 'Дүүрсэн (100%)'
    }
  },
  {
    title: 'Цэнэг бага',
    Icon: IconBatteryOff,
    summaryKey: 'lowBattery',
    filter: {
      id: 'quick-low-battery',
      field: 'batteryLevelPercent',
      operator: 'less_than',
      value: '20',
      label: 'Цэнэг бага (<20%)'
    }
  }
] as const satisfies readonly {
  title: string;
  Icon: typeof IconTrash;
  summaryKey: 'full' | 'lowBattery';
  filter: ActiveFilter;
}[];

/**
 * Дүүрэг/хороогоор бүлэглэсэн савны жагсаалт — зохицуулалт л хийнэ.
 *
 * Хүснэгт, нэгдсэн үзүүлэлт, устгах цонх тус бүр өөрийн файлтай. Өмнө нь энэ
 * бүхэн 865 мөрийн нэг функц дотор байв.
 */
export function BinsViewGrouped() {
  const { canPerformAction, isKhorooLeader, isAdmin } = useRolePermissions();
  // Харагдац нь URL-д — дашбоардаас `?view=map`-аар шууд газрын зураг дээр
  // буух, буцах/дахин ачаалахад сонголт хадгалагдах хоёулаа үүнээс.
  const router = useRouter();
  const searchParams = useSearchParams();
  const view = searchParams.get('view') === 'map' ? 'map' : 'list';
  const [currentPage, setCurrentPage] = useState(0);
  // Байршлын бүлэг цөөн (~21) — анхдагчаар нэг хуудсанд бүгд багтана.
  const [itemsPerPage, setItemsPerPage] = useState(50);
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set());
  const [selectedBins, setSelectedBins] = useState<Set<number>>(new Set());
  const [showDeleteDialog, setShowDeleteDialog] = useState(false);
  // `searchInput` нь бичиж буй утга, `searchTerm` нь илгээгдсэн утга (Enter
  // эсвэл «Хайх») — товчлуур дарах бүрд дахин татахгүйн тулд хоёр тусдаа.
  const [searchInput, setSearchInput] = useState('');
  const [searchTerm, setSearchTerm] = useState('');

  const {
    activeFilters,
    sortConfig,
    removeFilter,
    clearAllFilters,
    handleSort,
    setActiveFilters
  } = useTableFilters();

  const paginationParams: PaginationParams = useMemo(() => {
    const params: any = {
      page: currentPage,
      size: itemsPerPage,
      sortBy: sortConfig?.field || 'district',
      sortDirection: sortConfig?.direction || 'asc'
    };
    // Хайлтын мөр нь баганын шүүлтүүрээс тусдаа `keyword` параметрээр явна.
    if (searchTerm) params.keyword = searchTerm;
    const filterSearch = buildFilterSearch(activeFilters);
    if (filterSearch) params.search = filterSearch;
    return params;
  }, [currentPage, itemsPerPage, activeFilters, sortConfig, searchTerm]);

  const {
    data: groupedBins,
    loading,
    error,
    pagination,
    refetch
  } = useGroupedBins(true, paginationParams);

  // Нийт/идэвхтэй/дүүрсэн савны нэгдсэн тоо.
  const { data: binSummary } = useBinSummary();

  useEffect(() => {
    setCurrentPage(0);
  }, [activeFilters, sortConfig, searchTerm]);

  const isQuickOn = (id: string) => activeFilters.some((f) => f.id === id);
  const toggleQuick = (quick: ActiveFilter) =>
    setActiveFilters(
      isQuickOn(quick.id)
        ? activeFilters.filter((f) => f.id !== quick.id)
        : [...activeFilters, quick]
    );
  const anyQuickOn = QUICK_FILTERS.some((q) => isQuickOn(q.filter.id));

  // Түргэн шүүлтүүр асаалттай үед олдсон савнууд шууд харагдах ёстой —
  // бүлгүүдийг нээнэ.
  useEffect(() => {
    if (!anyQuickOn || !groupedBins) return;
    setExpandedGroups((prev) => {
      const next = new Set(prev);
      groupedBins.forEach((g: any) => next.add(`${g.khoroo}-${g.location}`));
      return next;
    });
  }, [anyQuickOn, groupedBins]);

  const toggleGroup = (khoroo: number, location: string) => {
    const key = `${khoroo}-${location}`;
    setExpandedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const toggleSelectBin = (binId: number) =>
    setSelectedBins((prev) => {
      const next = new Set(prev);
      if (next.has(binId)) next.delete(binId);
      else next.add(binId);
      return next;
    });

  const toggleSelectGroup = (groupBins: any[]) => {
    const ids = groupBins.map((b) => b.id);
    const allSelected = ids.every((id) => selectedBins.has(id));
    setSelectedBins((prev) => {
      const next = new Set(prev);
      ids.forEach((id) => (allSelected ? next.delete(id) : next.add(id)));
      return next;
    });
  };

  const exportToExcel = () => {
    const params = new URLSearchParams();
    // Хүснэгтэд харагдаж буй мөрүүдийг л экспортлоно.
    if (searchTerm) params.append('keyword', searchTerm);
    const filterSearch = buildFilterSearch(activeFilters);
    if (filterSearch) params.append('search', filterSearch);
    if (sortConfig?.field) params.append('sortBy', sortConfig.field);
    if (sortConfig?.direction) {
      params.append('sortDirection', sortConfig.direction);
    }
    return downloadXlsx('/api/export/bins', params, 'bins_export');
  };

  if (loading && !groupedBins) return <BinsGroupedSkeleton />;

  if (error) {
    return (
      <PageContainer>
        <div className='flex flex-1 flex-col items-center justify-center space-y-4'>
          <IconAlertTriangle className='text-muted-foreground h-12 w-12' />
          <div className='text-center'>
            <h2 className='text-lg font-semibold'>Алдаа гарлаа</h2>
            <p className='text-muted-foreground'>
              Мэдээлэл ачааллахад алдаа гарлаа: {error}
            </p>
            <Button onClick={refetch} className='mt-4'>
              Дахин оролдох
            </Button>
          </div>
        </div>
      </PageContainer>
    );
  }

  const activeBins =
    binSummary?.active ?? pagination.statistics?.totalActiveBins ?? 0;

  return (
    <PageContainer>
      <div className='flex flex-1 flex-col space-y-6'>
        <div className='flex items-center justify-between'>
          <h1 className='text-3xl font-bold tracking-tight'>
            Хогийн савны жагсаалт
          </h1>
          <div className='flex items-center gap-2'>
            {selectedBins.size > 0 && canPerformAction('canDeleteBins') && (
              <Button
                variant='destructive'
                size='sm'
                onClick={() => setShowDeleteDialog(true)}
              >
                <IconTrash className='mr-2 h-4 w-4' />
                Устгах ({selectedBins.size})
              </Button>
            )}
            {/* Экспорт нь бүсээр шүүгддэггүй тул backend дээр /export/** нь
                хорооны даргад 403 буцаана — 403 өгөх товч үзүүлэхгүй. */}
            {!isKhorooLeader && (
              <Button onClick={exportToExcel} variant='outline' size='sm'>
                <IconDownload className='mr-2 h-4 w-4' />
                Excel татах
              </Button>
            )}
          </div>
        </div>

        {/* Жагсаалт / газрын зураг хооронд шилжих таб. Сонголт нь URL-д
            (?view=map) үлдэнэ — дашбоардын газрын зураг дээр дарахад шууд
            энэ табаар нээгдэнэ. */}
        <Tabs
          value={view}
          onValueChange={(v) =>
            router.replace(
              v === 'map' ? '/dashboard/bins?view=map' : '/dashboard/bins'
            )
          }
        >
          <TabsList>
            <TabsTrigger value='list'>Жагсаалт</TabsTrigger>
            <TabsTrigger value='map'>Газрын зураг</TabsTrigger>
          </TabsList>
        </Tabs>

        {view === 'map' ? (
          <AllBinsMap height='72vh' className='h-[60vh] md:h-[72vh]' />
        ) : (
          <>
        <BinsGroupedStats
          groupCount={pagination.totalElements}
          activeBins={activeBins}
          totalBins={binSummary?.total ?? activeBins}
          fullBins={binSummary?.full ?? 0}
          lowBatteryBins={binSummary?.lowBattery ?? 0}
          avgStorage={pagination.statistics?.overallAvgStorageLevelPercent || 0}
          avgBattery={pagination.statistics?.overallAvgBatteryLevelPercent || 0}
        />

        <Card>
          <CardHeader>
            <div className='flex flex-wrap items-center justify-between gap-4'>
              <div className='flex flex-wrap items-center gap-4'>
                <div>
                  <CardTitle>
                    Дүүрэг & Хороогоор ангилсан савны жагсаалт
                  </CardTitle>
                  <CardDescription>
                    {pagination.totalElements} бүлэг • {activeBins} идэвхтэй сав
                    • Хуудаслалт {currentPage + 1}/{pagination.totalPages}
                  </CardDescription>
                </div>

                <div className='flex items-center gap-2'>
                  <div className='relative'>
                    <IconSearch className='text-muted-foreground pointer-events-none absolute top-1/2 left-2.5 h-4 w-4 -translate-y-1/2' />
                    <Input
                      value={searchInput}
                      onChange={(e) => setSearchInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key !== 'Enter') return;
                        e.preventDefault();
                        setSearchTerm(searchInput.trim());
                      }}
                      placeholder='Хороо, дүүрэг, байршил, савны нэр, ID...'
                      className='w-[280px] pl-8'
                    />
                    {searchInput && (
                      <button
                        type='button'
                        onClick={() => {
                          setSearchInput('');
                          setSearchTerm('');
                        }}
                        className='text-muted-foreground hover:text-foreground absolute top-1/2 right-2 -translate-y-1/2'
                        aria-label='Хайлт цэвэрлэх'
                      >
                        <IconX className='h-4 w-4' />
                      </button>
                    )}
                  </div>
                  <Button
                    onClick={() => setSearchTerm(searchInput.trim())}
                    size='sm'
                  >
                    Хайх
                  </Button>
                </div>

                <div className='flex items-center gap-2'>
                  {QUICK_FILTERS.map(({ title, Icon, summaryKey, filter }) => (
                    <Button
                      key={filter.id}
                      size='sm'
                      variant={isQuickOn(filter.id) ? 'default' : 'outline'}
                      onClick={() => toggleQuick(filter)}
                    >
                      <Icon className='mr-1 h-4 w-4' />
                      {title} ({binSummary?.[summaryKey] ?? 0})
                    </Button>
                  ))}
                </div>
              </div>
              <Select
                value={itemsPerPage.toString()}
                onValueChange={(value) => {
                  setItemsPerPage(Number(value));
                  setCurrentPage(0);
                }}
              >
                <SelectTrigger className='w-[100px]'>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {[20, 50, 100, 200].map((size) => (
                    <SelectItem key={size} value={String(size)}>
                      {size}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </CardHeader>
          <CardContent>
            <ActiveFilters
              activeFilters={activeFilters}
              onRemoveFilter={removeFilter}
              onClearAll={clearAllFilters}
            />

            <BinsGroupedTable
              groups={groupedBins}
              selectedBins={selectedBins}
              expandedGroups={expandedGroups}
              onToggleGroup={toggleGroup}
              onToggleSelectBin={toggleSelectBin}
              onToggleSelectGroup={toggleSelectGroup}
              activeFilters={activeFilters}
              sortConfig={sortConfig}
              onSort={handleSort}
              onFilterChange={setActiveFilters}
              hasSearch={Boolean(searchTerm)}
            />

            <TablePagination
              currentPage={currentPage}
              totalPages={pagination.totalPages}
              hasPrevious={pagination.hasPrevious}
              hasNext={pagination.hasNext}
              onPageChange={setCurrentPage}
            />
          </CardContent>
        </Card>

        {isAdmin && <ArchivedBinsCard onRestored={refetch} />}
          </>
        )}
      </div>

      <BinDeleteDialog
        open={showDeleteDialog}
        onOpenChange={setShowDeleteDialog}
        binIds={Array.from(selectedBins)}
        onDeleted={() => {
          setSelectedBins(new Set());
          refetch();
        }}
      />
    </PageContainer>
  );
}

function BinsGroupedSkeleton() {
  return (
    <PageContainer>
      <div className='flex flex-1 flex-col space-y-6'>
        <h1 className='text-3xl font-bold tracking-tight'>
          Хогийн савны жагсаалт
        </h1>
        <div className='grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4'>
          {[1, 2, 3, 4].map((i) => (
            <Card key={i}>
              <CardHeader className='pb-3'>
                <div className='bg-muted h-4 w-24 animate-pulse rounded' />
              </CardHeader>
              <CardContent>
                <div className='bg-muted mb-2 h-8 w-16 animate-pulse rounded' />
                <div className='bg-muted h-3 w-32 animate-pulse rounded' />
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    </PageContainer>
  );
}
