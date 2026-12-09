import { useEffect, useRef, useState, type DragEvent } from 'react';
import {
    BadgeCheck,
    Building2,
    Check,
    CloudUpload,
    Crop,
    ImagePlus,
    LoaderCircle,
    RotateCcw,
    Save,
    Trash2,
    X,
} from 'lucide-react';
import { api, getErrorMessage, type AuthUser } from './api';

const maximumLogoSize = 2 * 1024 * 1024;
const allowedExtensions = ['jpg', 'jpeg', 'png', 'webp'];
const allowedMimeTypes = ['image/jpeg', 'image/png', 'image/webp'];

type CropMode = 'original' | 'square' | 'landscape';

interface LogoMetadata {
    logo_url: string | null;
    file_size_bytes: number | null;
    last_updated: string | null;
}

interface SelectedLogo {
    file: File;
    objectUrl: string;
    image: HTMLImageElement;
    width: number;
    height: number;
}

export function SchoolBrandingPage({
    user,
    setUser,
}: {
    user: AuthUser;
    setUser: (user: AuthUser | null) => void;
}) {
    const schoolName = user.institution?.name ?? 'Your school';
    const [logo, setLogo] = useState<LogoMetadata>({
        logo_url: user.institution?.logo_url ?? null,
        file_size_bytes: null,
        last_updated: null,
    });
    const [logoDimensions, setLogoDimensions] = useState<{ width: number; height: number } | null>(null);
    const [selectedLogo, setSelectedLogo] = useState<SelectedLogo | null>(null);
    const [cropMode, setCropMode] = useState<CropMode>('original');
    const [zoom, setZoom] = useState(1);
    const [horizontalPosition, setHorizontalPosition] = useState(0.5);
    const [verticalPosition, setVerticalPosition] = useState(0.5);
    const [cropPreviewUrl, setCropPreviewUrl] = useState<string | null>(null);
    const [isDragging, setIsDragging] = useState(false);
    const [isLoading, setIsLoading] = useState(true);
    const [isUploading, setIsUploading] = useState(false);
    const [isRemoving, setIsRemoving] = useState(false);
    const [uploadProgress, setUploadProgress] = useState<number | null>(null);
    const [confirmRemoval, setConfirmRemoval] = useState(false);
    const [message, setMessage] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);
    const cropCanvasRef = useRef<HTMLCanvasElement>(null);

    useEffect(() => {
        let active = true;

        api.get<{ data: LogoMetadata }>('/api/institution/logo/metadata')
            .then(({ data }) => {
                if (active) {
                    setLogo(data.data);
                    setError(null);
                }
            })
            .catch((reason: unknown) => {
                if (active) {
                    setError(getErrorMessage(reason, 'Unable to load current school branding.'));
                }
            })
            .finally(() => {
                if (active) {
                    setIsLoading(false);
                }
            });

        return () => {
            active = false;
        };
    }, []);

    useEffect(() => {
        if (!selectedLogo) {
            setCropPreviewUrl(null);

            return;
        }

        return () => URL.revokeObjectURL(selectedLogo.objectUrl);
    }, [selectedLogo]);

    useEffect(() => {
        if (!selectedLogo || !cropCanvasRef.current) {
            return;
        }

        drawLogoCrop(
            cropCanvasRef.current,
            selectedLogo,
            cropAspectRatio(selectedLogo, cropMode),
            zoom,
            horizontalPosition,
            verticalPosition,
        );
        setCropPreviewUrl(cropCanvasRef.current.toDataURL('image/webp', 0.9));
    }, [selectedLogo, cropMode, zoom, horizontalPosition, verticalPosition]);

    function chooseFile(file: File | undefined) {
        if (!file) {
            return;
        }

        const extension = file.name.split('.').pop()?.toLowerCase();

        if (!extension || !allowedExtensions.includes(extension) || !allowedMimeTypes.includes(file.type)) {
            setError('Choose a JPG, JPEG, PNG, or WebP image.');

            return;
        }

        if (file.size > maximumLogoSize) {
            setError('The selected image is larger than 2 MB.');

            return;
        }

        const objectUrl = URL.createObjectURL(file);
        const image = new Image();
        image.onload = () => {
            setSelectedLogo({
                file,
                objectUrl,
                image,
                width: image.naturalWidth,
                height: image.naturalHeight,
            });
            setCropMode('original');
            setZoom(1);
            setHorizontalPosition(0.5);
            setVerticalPosition(0.5);
            setError(null);
            setMessage(null);
        };
        image.onerror = () => {
            URL.revokeObjectURL(objectUrl);
            setError('This image could not be opened. Please choose another file.');
        };
        image.src = objectUrl;
    }

    function handleDrop(event: DragEvent<HTMLDivElement>) {
        event.preventDefault();
        setIsDragging(false);
        chooseFile(event.dataTransfer.files[0]);
    }

    function cancelSelection() {
        setSelectedLogo(null);
        setUploadProgress(null);

        if (fileInputRef.current) {
            fileInputRef.current.value = '';
        }
    }

    async function editCurrentLogo() {
        if (!logo.logo_url) {
            return;
        }

        setError(null);

        try {
            const { data: blob } = await api.get<Blob>(logo.logo_url, { responseType: 'blob' });
            const extension = blob.type === 'image/jpeg' ? 'jpg' : blob.type.split('/')[1] || 'png';
            chooseFile(new File([blob], `school-logo.${extension}`, { type: blob.type }));
        } catch (reason: unknown) {
            setError(getErrorMessage(reason, 'Unable to open the current logo for editing.'));
        }
    }

    async function saveLogo() {
        if (!selectedLogo) {
            return;
        }

        setError(null);
        setMessage(null);
        setIsUploading(true);
        setUploadProgress(0);

        try {
            const croppedFile = await createCroppedLogo(
                selectedLogo,
                cropAspectRatio(selectedLogo, cropMode),
                zoom,
                horizontalPosition,
                verticalPosition,
            );

            if (croppedFile.size > maximumLogoSize) {
                throw new Error('The cropped image is larger than 2 MB. Adjust the crop and try again.');
            }

            const formData = new FormData();
            formData.append('logo', croppedFile);
            const { data } = await api.post<{ data: LogoMetadata }>('/api/institution/logo', formData, {
                onUploadProgress: (progressEvent) => {
                    if (progressEvent.total) {
                        setUploadProgress(Math.round((progressEvent.loaded / progressEvent.total) * 100));
                    }
                },
            });

            setLogo(data.data);
            const aspectRatio = cropAspectRatio(selectedLogo, cropMode);
            setLogoDimensions(aspectRatio >= 1
                ? { width: 512, height: Math.round(512 / aspectRatio) }
                : { width: Math.round(512 * aspectRatio), height: 512 });
            if (user.institution) {
                setUser({ ...user, institution: { ...user.institution, logo_url: data.data.logo_url } });
            }
            cancelSelection();
            setMessage('School logo saved and updated across your dashboard.');
        } catch (reason: unknown) {
            setError(reason instanceof Error
                ? reason.message
                : getErrorMessage(reason, 'Unable to upload the school logo.'));
        } finally {
            setIsUploading(false);
            setUploadProgress(null);
        }
    }

    async function removeLogo() {
        setIsRemoving(true);
        setError(null);

        try {
            const { data } = await api.delete<{ data: LogoMetadata }>('/api/institution/logo');
            setLogo(data.data);
            setLogoDimensions(null);
            setConfirmRemoval(false);
            if (user.institution) {
                setUser({ ...user, institution: { ...user.institution, logo_url: null } });
            }
            setMessage('School logo removed.');
        } catch (reason: unknown) {
            setError(getErrorMessage(reason, 'Unable to remove the school logo.'));
        } finally {
            setIsRemoving(false);
        }
    }

    return (
        <div className="space-y-6">
            <header>
                <p className="text-sm font-semibold uppercase tracking-[0.16em] text-indigo-700">Institution settings</p>
                <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-950">School Branding &amp; Identity</h1>
                <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">Manage your institution&apos;s logo and visual identity across the platform.</p>
            </header>

            {message && <div role="status" className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800"><Check className="size-4 shrink-0" />{message}</div>}
            {error && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</div>}

            <div className="grid gap-5 xl:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
                <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
                    <div className="flex items-start justify-between gap-4">
                        <div>
                            <h2 className="text-lg font-semibold text-slate-950">Current school logo</h2>
                            <p className="mt-1 text-sm text-slate-500">Your logo appears in the school dashboard and account experience.</p>
                        </div>
                        <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold ${logo.logo_url ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>
                            <span className={`size-1.5 rounded-full ${logo.logo_url ? 'bg-emerald-500' : 'bg-slate-400'}`} />
                            {logo.logo_url ? 'Logo active' : 'No logo uploaded'}
                        </span>
                    </div>

                    <div className="mt-6 flex min-h-64 flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-gradient-to-br from-slate-50 to-indigo-50/50 p-6">
                        {logo.logo_url ? (
                            <img
                                src={logo.logo_url}
                                alt={`${schoolName} logo`}
                                onLoad={(event) => setLogoDimensions({
                                    width: event.currentTarget.naturalWidth,
                                    height: event.currentTarget.naturalHeight,
                                })}
                                className="max-h-44 max-w-full object-contain"
                            />
                        ) : (
                            <div className="flex size-36 flex-col items-center justify-center gap-2 rounded-3xl border border-white bg-white/80 text-indigo-300 shadow-sm">
                                <Building2 className="size-12" />
                                <span className="text-xs font-medium text-slate-400">School identity</span>
                            </div>
                        )}
                        <p className="mt-4 text-center text-base font-semibold text-slate-900">{schoolName}</p>
                        <p className="mt-1 text-xs text-slate-500">{logo.logo_url ? 'Official institution logo' : 'Upload a logo to personalize your workspace'}</p>
                    </div>

                    <div className="mt-5 grid grid-cols-2 gap-3">
                        <MetadataItem label="Image dimensions" value={logoDimensions ? `${logoDimensions.width} × ${logoDimensions.height} px` : '—'} />
                        <MetadataItem label="File size" value={logo.file_size_bytes === null ? '—' : formatFileSize(logo.file_size_bytes)} />
                        <MetadataItem label="Status" value={logo.logo_url ? 'Active' : 'Not set'} />
                        <MetadataItem label="Last updated" value={formatUpdatedDate(logo.last_updated)} />
                    </div>

                    <div className="mt-5 flex flex-wrap gap-2">
                        {logo.logo_url && (
                            <>
                                <button type="button" onClick={editCurrentLogo} className="inline-flex h-10 items-center gap-2 rounded-xl border border-slate-200 px-4 text-sm font-semibold text-slate-700 transition hover:border-indigo-200 hover:bg-indigo-50 hover:text-indigo-800">
                                    <Crop className="size-4" /> Edit &amp; crop
                                </button>
                                <button type="button" onClick={() => setConfirmRemoval(true)} className="inline-flex h-10 items-center gap-2 rounded-xl border border-rose-200 px-4 text-sm font-semibold text-rose-700 transition hover:bg-rose-50">
                                    <Trash2 className="size-4" /> Remove logo
                                </button>
                            </>
                        )}
                    </div>
                    {isLoading && <p className="mt-4 text-xs text-slate-500">Loading logo details…</p>}
                </section>

                <div className="space-y-5">
                    <section className="rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-7">
                        <div>
                            <h2 className="text-lg font-semibold text-slate-950">{selectedLogo ? 'Adjust your logo' : 'Upload a new logo'}</h2>
                            <p className="mt-1 text-sm text-slate-500">Add a clear image file. You can crop it and preview before saving.</p>
                        </div>

                        <input
                            ref={fileInputRef}
                            type="file"
                            accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                            className="sr-only"
                            onChange={(event) => {
                                chooseFile(event.target.files?.[0]);
                                event.target.value = '';
                            }}
                        />

                        {!selectedLogo ? (
                            <div
                                onDragEnter={(event) => { event.preventDefault(); setIsDragging(true); }}
                                onDragOver={(event) => event.preventDefault()}
                                onDragLeave={() => setIsDragging(false)}
                                onDrop={handleDrop}
                                className={`mt-5 rounded-2xl border-2 border-dashed px-5 py-10 text-center transition ${isDragging ? 'border-indigo-500 bg-indigo-50' : 'border-slate-200 bg-slate-50/70 hover:border-indigo-300 hover:bg-indigo-50/40'}`}
                            >
                                <span className="mx-auto flex size-14 items-center justify-center rounded-2xl bg-indigo-100 text-indigo-700">
                                    <CloudUpload className="size-7" />
                                </span>
                                <p className="mt-4 font-semibold text-slate-900">Drag and drop your logo here</p>
                                <p className="mt-1 text-sm text-slate-500">or browse your device for an image</p>
                                <button type="button" onClick={() => fileInputRef.current?.click()} className="mt-5 inline-flex h-10 items-center gap-2 rounded-xl bg-indigo-700 px-4 text-sm font-semibold text-white transition hover:bg-indigo-800">
                                    <ImagePlus className="size-4" /> Browse files
                                </button>
                                <p className="mt-4 text-xs text-slate-500">JPG, JPEG, PNG or WebP · Maximum 2 MB</p>
                            </div>
                        ) : (
                            <div className="mt-5 space-y-5">
                                <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4">
                                    <div className="flex flex-col gap-5 md:flex-row md:items-center">
                                        <div className="flex min-h-48 flex-1 items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-white p-3">
                                            <canvas ref={cropCanvasRef} className="max-h-64 max-w-full object-contain" aria-label="Cropped logo preview" />
                                        </div>
                                        <div className="grid flex-1 gap-4">
                                            <label className="grid gap-1.5 text-sm font-medium text-slate-700">
                                                Crop shape
                                                <select value={cropMode} onChange={(event) => setCropMode(event.target.value as CropMode)} className="h-10 rounded-xl border border-slate-200 bg-white px-3 outline-none focus:border-indigo-500 focus:ring-4 focus:ring-indigo-100">
                                                    <option value="original">Keep original proportions</option>
                                                    <option value="square">Square</option>
                                                    <option value="landscape">Landscape (16:9)</option>
                                                </select>
                                            </label>
                                            <RangeControl label="Zoom" value={zoom} min={1} max={3} step={0.01} onChange={setZoom} suffix={`${zoom.toFixed(1)}×`} />
                                            <RangeControl label="Horizontal position" value={horizontalPosition} min={0} max={1} step={0.01} onChange={setHorizontalPosition} suffix={`${Math.round(horizontalPosition * 100)}%`} />
                                            <RangeControl label="Vertical position" value={verticalPosition} min={0} max={1} step={0.01} onChange={setVerticalPosition} suffix={`${Math.round(verticalPosition * 100)}%`} />
                                            <p className="text-xs leading-5 text-slate-500">{selectedLogo.width} × {selectedLogo.height} px · {formatFileSize(selectedLogo.file.size)}</p>
                                        </div>
                                    </div>
                                    <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                                        <div className="flex flex-wrap gap-2">
                                            <button type="button" onClick={() => fileInputRef.current?.click()} className="inline-flex h-9 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700 hover:bg-slate-50">
                                                <ImagePlus className="size-4" /> Replace
                                            </button>
                                            <button type="button" onClick={cancelSelection} className="inline-flex h-9 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700 hover:bg-slate-50">
                                                <RotateCcw className="size-4" /> Cancel
                                            </button>
                                        </div>
                                        <span className="max-w-full truncate text-xs text-slate-500">{selectedLogo.file.name}</span>
                                    </div>
                                </div>

                                <div className="grid gap-3 sm:grid-cols-2">
                                    <BrandPreview title="Dashboard sidebar" schoolName={schoolName} logoUrl={cropPreviewUrl ?? logo.logo_url} variant="sidebar" />
                                    <BrandPreview title="Login page" schoolName={schoolName} logoUrl={cropPreviewUrl ?? logo.logo_url} variant="login" />
                                </div>
                                <p className="text-xs leading-5 text-slate-500">The preview keeps the logo&apos;s proportions. Cropping trims the image; it will never stretch or distort it.</p>
                            </div>
                        )}

                        {isUploading && uploadProgress !== null && (
                            <div className="mt-5 space-y-2" role="status" aria-live="polite">
                                <div className="flex justify-between text-xs font-medium text-slate-600">
                                    <span>Uploading logo…</span><span>{uploadProgress}%</span>
                                </div>
                                <div className="h-2 overflow-hidden rounded-full bg-slate-100">
                                    <div className="h-full rounded-full bg-indigo-600 transition-[width]" style={{ width: `${uploadProgress}%` }} />
                                </div>
                            </div>
                        )}

                        {selectedLogo && (
                            <div className="mt-5 flex flex-wrap justify-end gap-2">
                                <button type="button" onClick={cancelSelection} disabled={isUploading} className="inline-flex h-11 items-center gap-2 rounded-xl border border-slate-200 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">
                                    <X className="size-4" /> Cancel
                                </button>
                                <button type="button" onClick={saveLogo} disabled={isUploading} className="inline-flex h-11 items-center gap-2 rounded-xl bg-indigo-700 px-5 text-sm font-semibold text-white transition hover:bg-indigo-800 disabled:cursor-not-allowed disabled:opacity-60">
                                    {isUploading ? <LoaderCircle className="size-4 animate-spin" /> : <Save className="size-4" />}
                                    {isUploading ? 'Saving…' : 'Save changes'}
                                </button>
                            </div>
                        )}
                    </section>

                    {!selectedLogo && (
                        <section className="rounded-3xl border border-indigo-100 bg-indigo-50/60 p-5 sm:p-6">
                            <div className="flex gap-3">
                                <BadgeCheck className="mt-0.5 size-5 shrink-0 text-indigo-700" />
                                <div>
                                    <h2 className="text-sm font-semibold text-indigo-950">A consistent school identity</h2>
                                    <p className="mt-1 text-sm leading-6 text-indigo-900/75">Use a clear, high-resolution logo. It will be stored privately for {schoolName} and shown without stretching.</p>
                                </div>
                            </div>
                        </section>
                    )}
                </div>
            </div>

            {confirmRemoval && (
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-4" role="presentation">
                    <div role="dialog" aria-modal="true" aria-labelledby="remove-logo-title" className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
                        <div className="flex size-11 items-center justify-center rounded-xl bg-rose-50 text-rose-700"><Trash2 className="size-5" /></div>
                        <h2 id="remove-logo-title" className="mt-4 text-lg font-semibold text-slate-950">Remove school logo?</h2>
                        <p className="mt-2 text-sm leading-6 text-slate-600">This removes the current logo from the school dashboard. You can upload another logo at any time.</p>
                        <div className="mt-6 flex justify-end gap-2">
                            <button type="button" onClick={() => setConfirmRemoval(false)} disabled={isRemoving} className="h-10 rounded-xl border border-slate-200 px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50">Keep logo</button>
                            <button type="button" onClick={removeLogo} disabled={isRemoving} className="inline-flex h-10 items-center gap-2 rounded-xl bg-rose-700 px-4 text-sm font-semibold text-white hover:bg-rose-800 disabled:opacity-60">
                                {isRemoving && <LoaderCircle className="size-4 animate-spin" />}
                                Remove logo
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}

function MetadataItem({ label, value }: { label: string; value: string }) {
    return (
        <div className="rounded-xl border border-slate-100 bg-slate-50 px-3 py-3">
            <p className="text-xs font-medium text-slate-500">{label}</p>
            <p className="mt-1 break-words text-sm font-semibold text-slate-800">{value}</p>
        </div>
    );
}

function BrandPreview({
    title,
    schoolName,
    logoUrl,
    variant,
}: {
    title: string;
    schoolName: string;
    logoUrl: string | null;
    variant: 'sidebar' | 'login';
}) {
    return (
        <div className="rounded-xl border border-slate-200 bg-white p-3">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">{title} preview</p>
            {variant === 'sidebar' ? (
                <div className="flex items-center gap-2 rounded-lg bg-slate-50 p-3">
                    <LogoMark logoUrl={logoUrl} className="size-9 rounded-lg" />
                    <span className="min-w-0 truncate text-sm font-semibold text-slate-800">{schoolName}</span>
                </div>
            ) : (
                <div className="flex items-center gap-3 rounded-lg border border-slate-100 p-3">
                    <LogoMark logoUrl={logoUrl} className="size-11 rounded-xl" />
                    <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-slate-900">{schoolName}</p>
                        <p className="text-xs text-slate-500">Sign in to your school</p>
                    </div>
                </div>
            )}
        </div>
    );
}

function LogoMark({ logoUrl, className }: { logoUrl: string | null; className: string }) {
    return (
        <span className={`flex shrink-0 items-center justify-center overflow-hidden border border-slate-200 bg-white p-1 ${className}`}>
            {logoUrl ? <img src={logoUrl} alt="" className="size-full object-contain" /> : <Building2 className="size-5 text-indigo-300" />}
        </span>
    );
}

function RangeControl({
    label,
    value,
    min,
    max,
    step,
    onChange,
    suffix,
}: {
    label: string;
    value: number;
    min: number;
    max: number;
    step: number;
    onChange: (value: number) => void;
    suffix: string;
}) {
    return (
        <label className="grid gap-1 text-xs font-medium text-slate-600">
            <span className="flex justify-between gap-2"><span>{label}</span><span>{suffix}</span></span>
            <input type="range" min={min} max={max} step={step} value={value} onChange={(event) => onChange(Number(event.target.value))} className="accent-indigo-700" />
        </label>
    );
}

function cropAspectRatio(logo: SelectedLogo, mode: CropMode): number {
    if (mode === 'square') {
        return 1;
    }

    if (mode === 'landscape') {
        return 16 / 9;
    }

    return logo.width / logo.height;
}

function drawLogoCrop(
    canvas: HTMLCanvasElement,
    logo: SelectedLogo,
    aspectRatio: number,
    zoom: number,
    horizontalPosition: number,
    verticalPosition: number,
): void {
    const canvasWidth = aspectRatio >= 1 ? 512 : Math.round(512 * aspectRatio);
    const canvasHeight = aspectRatio >= 1 ? Math.round(512 / aspectRatio) : 512;
    canvas.width = canvasWidth;
    canvas.height = canvasHeight;
    const context = canvas.getContext('2d');

    if (!context) {
        throw new Error('Your browser could not prepare the logo preview.');
    }

    const sourceRatio = logo.width / logo.height;
    let cropWidth = logo.width;
    let cropHeight = logo.height;

    if (sourceRatio > aspectRatio) {
        cropWidth = logo.height * aspectRatio;
    } else {
        cropHeight = logo.width / aspectRatio;
    }

    cropWidth /= zoom;
    cropHeight /= zoom;
    const sourceX = (logo.width - cropWidth) * horizontalPosition;
    const sourceY = (logo.height - cropHeight) * verticalPosition;
    context.clearRect(0, 0, canvasWidth, canvasHeight);
    context.imageSmoothingQuality = 'high';
    context.drawImage(logo.image, sourceX, sourceY, cropWidth, cropHeight, 0, 0, canvasWidth, canvasHeight);
}

async function createCroppedLogo(
    logo: SelectedLogo,
    aspectRatio: number,
    zoom: number,
    horizontalPosition: number,
    verticalPosition: number,
): Promise<File> {
    const canvas = document.createElement('canvas');
    drawLogoCrop(canvas, logo, aspectRatio, zoom, horizontalPosition, verticalPosition);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp', 0.9));

    if (!blob) {
        throw new Error('Your browser could not prepare the cropped logo.');
    }

    const extension = blob.type === 'image/webp' ? 'webp' : 'png';
    const name = logo.file.name.replace(/\.[^.]+$/, '');

    return new File([blob], `${name}-cropped.${extension}`, { type: blob.type || 'image/png' });
}

function formatFileSize(bytes: number): string {
    if (bytes < 1024 * 1024) {
        return `${Math.max(1, Math.round(bytes / 1024))} KB`;
    }

    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatUpdatedDate(value: string | null): string {
    if (!value) {
        return '—';
    }

    const date = new Date(value);

    return Number.isNaN(date.getTime())
        ? '—'
        : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(date);
}
