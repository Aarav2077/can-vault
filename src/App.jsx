import { useEffect, useMemo, useState } from 'react'
import { supabase } from './supabaseClient'

export default function App() {
  const [cans, setCans] = useState([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [selectedBrand, setSelectedBrand] = useState('ALL')
  const [sortBy, setSortBy] = useState('brand_asc')
  const [selectedCan, setSelectedCan] = useState(null)

  // Admin & Upload state
  const [session, setSession] = useState(null)
  const [showAdmin, setShowAdmin] = useState(false)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [authError, setAuthError] = useState('')

  // New can form state
  const [brand, setBrand] = useState('')
  const [name, setName] = useState('')
  const [year, setYear] = useState('')
  const [volume, setVolume] = useState('')
  const [imageFile, setImageFile] = useState(null)
  const [submitting, setSubmitting] = useState(false)

  // Edit modal state
  const [isEditing, setIsEditing] = useState(false)
  const [editBrand, setEditBrand] = useState('')
  const [editName, setEditName] = useState('')
  const [editYear, setEditYear] = useState('')
  const [editVolume, setEditVolume] = useState('')
  const [editImageFile, setEditImageFile] = useState(null)
  const [updating, setUpdating] = useState(false)
  const [deleting, setDeleting] = useState(false)

  useEffect(() => {
    fetchCans()
    supabase.auth.getSession().then(({ data: { session } }) => setSession(session))
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session)
    })
    return () => subscription.unsubscribe()
  }, [])

  async function fetchCans() {
    setLoading(true)
    const { data, error } = await supabase.from('cans').select('*')
    if (!error && data) setCans(data)
    setLoading(false)
  }

  function extractStoragePath(publicUrl) {
    if (!publicUrl) return null
    const marker = '/object/public/can-photos/'
    const idx = publicUrl.indexOf(marker)
    return idx !== -1 ? publicUrl.slice(idx + marker.length) : null
  }

  const brands = useMemo(() => {
    const unique = [...new Set(cans.map((c) => c.brand).filter(Boolean))]
    return unique.sort((a, b) => a.localeCompare(b))
  }, [cans])

  const filteredCans = useMemo(() => {
    return cans
      .filter((can) => {
        const matchesBrand = selectedBrand === 'ALL' || can.brand === selectedBrand
        const q = search.toLowerCase().trim()
        const matchesSearch =
          !q ||
          can.brand?.toLowerCase().includes(q) ||
          can.name?.toLowerCase().includes(q) ||
          String(can.year || '').includes(q)
        return matchesBrand && matchesSearch
      })
      .sort((a, b) => {
        if (sortBy === 'brand_asc') return (a.brand || '').localeCompare(b.brand || '')
        if (sortBy === 'name_asc') return (a.name || '').localeCompare(b.name || '')
        if (sortBy === 'year_desc') return (b.year || 0) - (a.year || 0)
        if (sortBy === 'year_asc') return (a.year || 9999) - (b.year || 9999)
        if (sortBy === 'newest') return new Date(b.created_at) - new Date(a.created_at)
        return 0
      })
  }, [cans, search, selectedBrand, sortBy])

  async function handleLogin(e) {
    e.preventDefault()
    setAuthError('')
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    if (error) setAuthError(error.message)
  }

  async function handleAddCan(e) {
    e.preventDefault()
    if (!brand.trim() || !name.trim()) return
    setSubmitting(true)

    let imageUrl = ''
    if (imageFile) {
      const fileExt = imageFile.name.split('.').pop()
      const filePath = `${Date.now()}-${Math.random().toString(36).slice(2)}.${fileExt}`
      const { error: uploadError } = await supabase.storage
        .from('can-photos')
        .upload(filePath, imageFile)

      if (uploadError) {
        alert('Image upload failed: ' + uploadError.message)
        setSubmitting(false)
        return
      }

      const { data: urlData } = supabase.storage.from('can-photos').getPublicUrl(filePath)
      imageUrl = urlData.publicUrl
    }

    const { error: insertError } = await supabase.from('cans').insert([
      {
        brand: brand.trim(),
        name: name.trim(),
        year: year ? parseInt(year, 10) : null,
        volume: volume.trim() || null,
        image_url: imageUrl || null,
      },
    ])

    if (insertError) {
      alert('Save failed: ' + insertError.message)
    } else {
      setBrand('')
      setName('')
      setYear('')
      setVolume('')
      setImageFile(null)
      fetchCans()
    }
    setSubmitting(false)
  }

  function openCanModal(can) {
    setSelectedCan(can)
    setIsEditing(false)
    setEditBrand(can.brand || '')
    setEditName(can.name || '')
    setEditYear(can.year ? String(can.year) : '')
    setEditVolume(can.volume || '')
    setEditImageFile(null)
  }

  function closeModal() {
    setSelectedCan(null)
    setIsEditing(false)
    setEditImageFile(null)
  }

  async function handleUpdateCan(e) {
    e.preventDefault()
    if (!selectedCan || !editBrand.trim() || !editName.trim()) return
    setUpdating(true)

    let updatedImageUrl = selectedCan.image_url

    if (editImageFile) {
      const fileExt = editImageFile.name.split('.').pop()
      const filePath = `${Date.now()}-${Math.random().toString(36).slice(2)}.${fileExt}`
      const { error: uploadError } = await supabase.storage
        .from('can-photos')
        .upload(filePath, editImageFile)

      if (uploadError) {
        alert('New image upload failed: ' + uploadError.message)
        setUpdating(false)
        return
      }

      // Remove old photo from storage if one existed
      const oldPath = extractStoragePath(selectedCan.image_url)
      if (oldPath) {
        await supabase.storage.from('can-photos').remove([oldPath])
      }

      const { data: urlData } = supabase.storage.from('can-photos').getPublicUrl(filePath)
      updatedImageUrl = urlData.publicUrl
    }

    const updatedFields = {
      brand: editBrand.trim(),
      name: editName.trim(),
      year: editYear ? parseInt(editYear, 10) : null,
      volume: editVolume.trim() || null,
      image_url: updatedImageUrl,
    }

    const { data, error } = await supabase
      .from('cans')
      .update(updatedFields)
      .eq('id', selectedCan.id)
      .select()
      .single()

    if (error) {
      alert('Update failed: ' + error.message)
    } else {
      setSelectedCan(data)
      setIsEditing(false)
      setEditImageFile(null)
      fetchCans()
    }
    setUpdating(false)
  }

  async function handleDeleteCan() {
    if (!selectedCan) return
    const confirmed = window.confirm(`Delete "${selectedCan.brand} - ${selectedCan.name}" permanently?`)
    if (!confirmed) return

    setDeleting(true)

    const { error } = await supabase.from('cans').delete().eq('id', selectedCan.id)

    if (error) {
      alert('Delete failed: ' + error.message)
      setDeleting(false)
      return
    }

    const oldPath = extractStoragePath(selectedCan.image_url)
    if (oldPath) {
      await supabase.storage.from('can-photos').remove([oldPath])
    }

    setDeleting(false)
    closeModal()
    fetchCans()
  }

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col">
      {/* Header */}
      <header className="border-b border-zinc-800 bg-zinc-900/70 backdrop-blur sticky top-0 z-10">
        <div className="max-w-6xl mx-auto px-4 py-4 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Aarav's Can Vault</h1>
            <p className="text-xs text-zinc-400">{cans.length} cans in collection</p>
          </div>
          <button
            onClick={() => setShowAdmin(!showAdmin)}
            className="px-3 py-1.5 text-sm rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-zinc-700 transition"
          >
            {session ? '+ Add Can' : 'Admin'}
          </button>
        </div>
      </header>

      {/* Admin / Add Can Panel */}
      {showAdmin && (
        <div className="max-w-6xl w-full mx-auto px-4 pt-6">
          <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-5">
            {!session ? (
              <form onSubmit={handleLogin} className="max-w-sm space-y-3">
                <h2 className="font-semibold text-lg">Admin Sign In</h2>
                {authError && <p className="text-sm text-red-400">{authError}</p>}
                <input
                  type="email"
                  placeholder="Email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-sm"
                  required
                />
                <input
                  type="password"
                  placeholder="Password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-sm"
                  required
                />
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-sm font-medium"
                >
                  Sign In
                </button>
              </form>
            ) : (
              <form onSubmit={handleAddCan} className="space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="font-semibold text-lg">Add New Can</h2>
                  <button
                    type="button"
                    onClick={() => supabase.auth.signOut()}
                    className="text-xs text-zinc-400 hover:text-zinc-200"
                  >
                    Sign out
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
                  <input
                    type="text"
                    placeholder="Brand (e.g. Coca-Cola) *"
                    value={brand}
                    onChange={(e) => setBrand(e.target.value)}
                    className="px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-sm"
                    required
                  />
                  <input
                    type="text"
                    placeholder="Can Name / Flavor *"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-sm"
                    required
                  />
                  <input
                    type="number"
                    placeholder="Year (e.g. 2024)"
                    value={year}
                    onChange={(e) => setYear(e.target.value)}
                    className="px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-sm"
                  />
                  <input
                    type="text"
                    placeholder="Volume (e.g. 330ml)"
                    value={volume}
                    onChange={(e) => setVolume(e.target.value)}
                    className="px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-sm"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-4">
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => setImageFile(e.target.files?.[0] || null)}
                    className="text-sm text-zinc-400 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-zinc-800 file:text-zinc-200 hover:file:bg-zinc-700"
                  />
                  <button
                    type="submit"
                    disabled={submitting}
                    className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-sm font-medium"
                  >
                    {submitting ? 'Saving...' : 'Save Can'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Controls: Search, Filter, Sort */}
      <main className="max-w-6xl w-full mx-auto px-4 py-6 space-y-6 flex-1">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <input
            type="text"
            placeholder="Search brand, name, or year..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="px-3.5 py-2 rounded-lg bg-zinc-900 border border-zinc-800 text-sm focus:outline-none focus:border-zinc-600"
          />
          <select
            value={selectedBrand}
            onChange={(e) => setSelectedBrand(e.target.value)}
            className="px-3.5 py-2 rounded-lg bg-zinc-900 border border-zinc-800 text-sm focus:outline-none focus:border-zinc-600"
          >
            <option value="ALL">All Brands</option>
            {brands.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            className="px-3.5 py-2 rounded-lg bg-zinc-900 border border-zinc-800 text-sm focus:outline-none focus:border-zinc-600"
          >
            <option value="brand_asc">Sort: Brand (A–Z)</option>
            <option value="name_asc">Sort: Name (A–Z)</option>
            <option value="year_desc">Sort: Year (Newest First)</option>
            <option value="year_asc">Sort: Year (Oldest First)</option>
            <option value="newest">Sort: Recently Added</option>
          </select>
        </div>

        {/* Gallery Grid */}
        {loading ? (
          <p className="text-zinc-400 text-sm">Loading collection...</p>
        ) : filteredCans.length === 0 ? (
          <div className="text-center py-16 border border-dashed border-zinc-800 rounded-xl">
            <p className="text-zinc-400">No cans found. Add your first can using the Admin button above!</p>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
            {filteredCans.map((can) => (
              <div
                key={can.id}
                onClick={() => openCanModal(can)}
                className="group cursor-pointer bg-zinc-900/60 border border-zinc-800/80 hover:border-emerald-500/50 rounded-2xl overflow-hidden transition-all duration-300 flex flex-col"
              >
                {/* Square Image Box */}
                <div className="aspect-square w-full bg-zinc-950 p-4 flex items-center justify-center overflow-hidden relative">
                  {can.image_url ? (
                    <img
                      src={can.image_url}
                      alt={can.name}
                      className="w-full h-full object-contain group-hover:scale-105 transition-transform duration-300"
                    />
                  ) : (
                    <span className="text-xs text-zinc-600">No Image</span>
                  )}
                </div>

                {/* Card Footer Info (Flex column keeps Year & Volume aligned at the bottom) */}
                <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                  <div>
                    <p className="text-xs font-bold uppercase tracking-wider text-emerald-400 mb-1">
                      {can.brand}
                    </p>
                    <h3 className="font-semibold text-sm text-zinc-100 leading-snug">
                      {can.name}
                    </h3>
                  </div>

                  <div className="flex items-center gap-2 text-xs text-zinc-400">
                    <span>{can.year || '—'}</span>
                    <span>•</span>
                    <span>{can.volume || '—'}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </main>

      {/* Footer */}
      <footer className="border-t border-zinc-800/80 bg-zinc-900/40 mt-12">
        <div className="max-w-6xl mx-auto px-4 py-6 text-center text-xs sm:text-sm text-zinc-400 space-y-1">
          <p>
            This application was made by{' '}
            <span className="font-medium text-zinc-200">Aarav Shrivastava</span>.
          </p>
          <p>
            For any query, contact{' '}
            <a
              href="mailto:aaravshrivastava29@gmail.com"
              className="text-emerald-400 hover:text-emerald-300 underline underline-offset-2"
            >
              aaravshrivastava29@gmail.com
            </a>
            .
          </p>
        </div>
      </footer>

      {/* Detail / Edit / Delete Modal */}
      {selectedCan && (
        <div
          onClick={closeModal}
          className="fixed inset-0 bg-black/75 flex items-center justify-center p-4 z-50"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-zinc-900 border border-zinc-800 rounded-2xl max-w-md w-full overflow-hidden"
          >
            {!isEditing ? (
              <>
                <div className="aspect-square bg-zinc-950 flex items-center justify-center">
                  {selectedCan.image_url ? (
                    <img
                      src={selectedCan.image_url}
                      alt={selectedCan.name}
                      className="w-full h-full object-contain p-6"
                    />
                  ) : (
                    <span className="text-sm text-zinc-600">No Image</span>
                  )}
                </div>
                <div className="p-5 space-y-2">
                  <p className="text-xs font-semibold uppercase tracking-wider text-emerald-400">
                    {selectedCan.brand}
                  </p>
                  <h2 className="text-xl font-bold">{selectedCan.name}</h2>
                  <p className="text-sm text-zinc-400">
                    {selectedCan.year ? `Year: ${selectedCan.year}` : 'Year unknown'}
                    {selectedCan.volume ? ` • Volume: ${selectedCan.volume}` : ''}
                  </p>
                  <div className="pt-4 flex items-center justify-between gap-2">
                    {session ? (
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => setIsEditing(true)}
                          className="px-3.5 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-sm font-medium"
                        >
                          Edit
                        </button>
                        <button
                          onClick={handleDeleteCan}
                          disabled={deleting}
                          className="px-3.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 disabled:opacity-50 text-sm font-medium"
                        >
                          {deleting ? 'Deleting...' : 'Delete'}
                        </button>
                      </div>
                    ) : (
                      <span />
                    )}
                    <button
                      onClick={closeModal}
                      className="px-4 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-sm"
                    >
                      Close
                    </button>
                  </div>
                </div>
              </>
            ) : (
              <form onSubmit={handleUpdateCan} className="p-5 space-y-3">
                <h2 className="text-lg font-bold">Edit Can Details</h2>
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Brand *</label>
                  <input
                    type="text"
                    value={editBrand}
                    onChange={(e) => setEditBrand(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-sm"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">Can Name / Flavor *</label>
                  <input
                    type="text"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-sm"
                    required
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs text-zinc-400 mb-1">Year</label>
                    <input
                      type="number"
                      value={editYear}
                      onChange={(e) => setEditYear(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs text-zinc-400 mb-1">Volume</label>
                    <input
                      type="text"
                      value={editVolume}
                      onChange={(e) => setEditVolume(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-zinc-950 border border-zinc-800 text-sm"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">
                    Replace Image (optional)
                  </label>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={(e) => setEditImageFile(e.target.files?.[0] || null)}
                    className="text-sm text-zinc-400 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:bg-zinc-800 file:text-zinc-200 hover:file:bg-zinc-700"
                  />
                </div>
                <div className="pt-3 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setIsEditing(false)}
                    className="px-4 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-sm"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={updating}
                    className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-sm font-medium"
                  >
                    {updating ? 'Saving...' : 'Save Changes'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  )
}