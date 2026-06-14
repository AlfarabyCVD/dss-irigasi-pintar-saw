// ===== SUPABASE INIT =====
const SUPABASE_URL = 'https://mnnxwyzerwtpuowcipos.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_-Qte8dacZyDSjj2PeqryIg_dsnrXpQH';
let supabaseClient = null;
try {
    if (!window.supabase || typeof window.supabase.createClient !== 'function') {
        throw new Error('Library Supabase belum termuat (cek koneksi internet / urutan <script> CDN supabase-js sebelum script.js).');
    }
    supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
} catch (initErr) {
    // Jangan biarkan error ini menghentikan eksekusi script (membuat semua tombol mati).
    console.error('Supabase init gagal:', initErr);
    if (typeof document !== 'undefined' && document.addEventListener) {
        document.addEventListener('DOMContentLoaded', () => {
            try { showToast('Koneksi Supabase gagal dimuat. Cek internet / CDN.', 'error'); } catch (_) {}
        });
    }
}

// ===== STATE =====
let dataAlternatif = [];
let dataKriteria = [];
let dataNilai = [];
let chartNilaiAlternatifInstance = null; // instance Chart.js (untuk di-destroy sebelum render ulang)

// ===== UTILITIES =====
function formatAngka(nilai, digit = 3) {
    return Number(nilai).toFixed(digit);
}

// ===== TOAST NOTIFICATION =====
function showToast(message, type = 'success') {
    const container = document.getElementById('toastContainer');
    const icons = { success: '', error: '', info: '' };
    const toast = document.createElement('div');
    toast.className = `toast toast-${type}`;
    toast.innerHTML = `<span>${icons[type] || ''}</span><span>${message}</span>`;
    toast.onclick = () => removeToast(toast);
    container.appendChild(toast);
    setTimeout(() => removeToast(toast), 4000);
}

function removeToast(toast) {
    if (!toast || toast.classList.contains('removing')) return;
    toast.classList.add('removing');
    setTimeout(() => toast.remove(), 300);
}

// ===== DELETE MODAL =====
let pendingDeleteAction = null;

function openDeleteModal(message, action) {
    document.getElementById('deleteModalMsg').textContent = message;
    document.getElementById('deleteModal').classList.add('active');
    pendingDeleteAction = action;
    const confirmBtn = document.getElementById('deleteModalConfirm');
    // Replace button to clear all old event listeners
    const newBtn = confirmBtn.cloneNode(true);
    confirmBtn.parentNode.replaceChild(newBtn, confirmBtn);
    newBtn.addEventListener('click', executeDelete);
}

function closeDeleteModal() {
    document.getElementById('deleteModal').classList.remove('active');
    pendingDeleteAction = null;
}

async function executeDelete() {
    if (!pendingDeleteAction) return;
    const action = pendingDeleteAction;
    closeDeleteModal();
    try {
        await action();
        showToast('Data berhasil dihapus.', 'success');
    } catch (err) {
        console.error('Delete error:', err);
        showToast('Gagal menghapus: ' + (err.message || 'Error'), 'error');
    }
}

// Close modals on overlay click
document.addEventListener('click', (e) => {
    if (e.target.classList.contains('modal-overlay')) {
        e.target.classList.remove('active');
        pendingDeleteAction = null;
    }
});

// ===== FETCH ALL DATA =====
async function fetchAll() {
    try {
        const [altRes, kritRes, nilaiRes] = await Promise.all([
            supabaseClient.from('alternatif').select('*').order('kode'),
            supabaseClient.from('kriteria').select('*').order('kode'),
            supabaseClient.from('nilai_alternatif').select('*')
        ]);

        if (altRes.error) throw altRes.error;
        if (kritRes.error) throw kritRes.error;
        if (nilaiRes.error) throw nilaiRes.error;

        dataAlternatif = altRes.data || [];
        dataKriteria = kritRes.data || [];
        dataNilai = nilaiRes.data || [];

        renderAll();
    } catch (err) {
        console.error('Fetch error:', err);
        showToast('Gagal memuat data: ' + (err.message || 'Cek koneksi Supabase'), 'error');
    }
}

function renderAll() {
    tampilAlternatif();
    tampilKriteria();
    tampilMatriks();
    renderChartNilaiAlternatif();
    hitungSAW();
}

// ===== CHART: PROFIL NILAI ALTERNATIF PER KRITERIA =====
function renderChartNilaiAlternatif() {
    const canvas = document.getElementById('chartNilaiAlternatif');
    if (!canvas || typeof Chart === 'undefined') return;

    // Destroy chart lama dulu agar tidak menumpuk / error saat fetchAll() dipanggil berulang
    if (chartNilaiAlternatifInstance) {
        chartNilaiAlternatifInstance.destroy();
        chartNilaiAlternatifInstance = null;
    }

    // Label X-axis dari kode kriteria (C1, C2, ...) diurutkan natural
    const kriteriaSorted = [...dataKriteria].sort((a, b) =>
        String(a.kode).localeCompare(String(b.kode), undefined, { numeric: true })
    );
    const labels = kriteriaSorted.map(k => k.kode);

    // Palet warna senada dark theme dashboard
    const palette = ['#22c97a', '#3b9eff', '#f4b400', '#ff5c6c', '#a78bfa', '#22d3ee', '#fb923c', '#f472b6'];

    // Tiap alternatif = satu line
    const datasets = dataAlternatif.map((alt, idx) => {
        const color = palette[idx % palette.length];
        const data = kriteriaSorted.map(k => {
            const found = dataNilai.find(n => n.alternatif_id === alt.id && n.kriteria_id === k.id);
            return found ? Number(found.nilai) : 0; // jika nilai belum ada -> 0
        });
        return {
            label: alt.kode,
            data,
            borderColor: color,
            backgroundColor: color + '33',
            pointBackgroundColor: color,
            pointBorderColor: color,
            pointRadius: 3,
            borderWidth: 2,
            tension: 0.3,
            fill: false
        };
    });

    chartNilaiAlternatifInstance = new Chart(canvas.getContext('2d'), {
        type: 'line',
        data: { labels, datasets },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            interaction: { mode: 'index', intersect: false },
            plugins: {
                legend: { labels: { color: '#e8edf5', font: { size: 12 } } },
                tooltip: {
                    backgroundColor: 'rgba(13, 33, 55, 0.95)',
                    titleColor: '#e8edf5',
                    bodyColor: '#8aa4c8',
                    borderColor: 'rgba(40, 120, 180, 0.4)',
                    borderWidth: 1
                }
            },
            scales: {
                x: {
                    ticks: { color: '#8aa4c8' },
                    grid: { color: 'rgba(255, 255, 255, 0.06)' }
                },
                y: {
                    beginAtZero: true,
                    ticks: { color: '#8aa4c8' },
                    grid: { color: 'rgba(255, 255, 255, 0.06)' }
                }
            }
        }
    });
}

// ===== RENDER: ALTERNATIF =====
function tampilAlternatif() {
    const tbody = document.getElementById('tabelAlternatif');
    if (!dataAlternatif.length) {
        tbody.innerHTML = '<tr><td colspan="6" class="empty-state">Belum ada data alternatif.</td></tr>';
        return;
    }
    tbody.innerHTML = dataAlternatif.map(item => `
        <tr>
            <td><strong>${item.kode}</strong></td>
            <td><strong>${item.zona}</strong><br><span>${item.nama}</span></td>
            <td>${item.jadwal}</td>
            <td>${item.intensitas_air}</td>
            <td>${item.pompa}</td>
            <td>
                <div class="aksi-buttons">
                    <button class="btn btn-edit" onclick="openEditAlternatif(${item.id})">Edit</button>
                    <button class="btn btn-delete" onclick="hapusAlternatif(${item.id}, '${item.kode}')">Hapus</button>
                </div>
            </td>
        </tr>
    `).join('');
}

// ===== RENDER: KRITERIA =====
function tampilKriteria() {
    const tbody = document.getElementById('tabelKriteria');
    const totalBobot = dataKriteria.reduce((t, item) => t + parseFloat(item.bobot || 0), 0);
    document.getElementById('totalBobot').textContent = formatAngka(totalBobot, 2);

    if (!dataKriteria.length) {
        tbody.innerHTML = '<tr><td colspan="6" class="empty-state">Belum ada data kriteria.</td></tr>';
        return;
    }
    tbody.innerHTML = dataKriteria.map(item => `
        <tr>
            <td><strong>${item.kode}</strong></td>
            <td>${item.nama}</td>
            <td>${formatAngka(item.bobot, 2)}</td>
            <td><span class="badge ${item.jenis}">${item.jenis}</span></td>
            <td>${item.alasan}</td>
            <td>
                <div class="aksi-buttons">
                    <button class="btn btn-edit" onclick="openEditKriteria(${item.id})">Edit</button>
                    <button class="btn btn-delete" onclick="hapusKriteria(${item.id}, '${item.kode}')">Hapus</button>
                </div>
            </td>
        </tr>
    `).join('');
}

// ===== RENDER: MATRIKS NILAI =====
function tampilMatriks() {
    const thead = document.getElementById('theadMatriks');
    const tbody = document.getElementById('tabelMatriks');

    // Build dynamic headers from kriteria
    let headerHtml = '<tr><th>Alternatif</th>';
    dataKriteria.forEach(k => {
        headerHtml += `<th>${k.kode}<br>${k.nama}</th>`;
    });
    headerHtml += '<th>Aksi</th></tr>';
    thead.innerHTML = headerHtml;

    if (!dataAlternatif.length) {
        tbody.innerHTML = `<tr><td colspan="${dataKriteria.length + 2}" class="empty-state">Belum ada data.</td></tr>`;
        return;
    }

    tbody.innerHTML = dataAlternatif.map(alt => {
        let row = `<tr><td><strong>${alt.kode}</strong><br>${alt.zona}</td>`;
        dataKriteria.forEach(krit => {
            const nilaiItem = dataNilai.find(n => n.alternatif_id === alt.id && n.kriteria_id === krit.id);
            const val = nilaiItem ? nilaiItem.nilai : '-';
            row += `<td>${val}</td>`;
        });
        // Kolom Aksi: maksimal 2 tombol per alternatif (tidak lagi satu tombol per kriteria)
        const jumlahNilai = dataNilai.filter(n => n.alternatif_id === alt.id).length;
        row += `<td><div class="aksi-buttons aksi-matriks">`;
        row += `<button class="btn btn-edit" onclick="openFormNilai()" title="Tambah / ubah nilai">Kelola Nilai</button>`;
        if (jumlahNilai > 0) {
            row += `<button class="btn btn-delete" onclick="hapusSemuaNilaiAlternatif(${alt.id}, '${alt.kode}')" title="Hapus semua nilai milik ${alt.kode}">Reset Nilai</button>`;
        }
        row += `</div></td>`;
        row += '</tr>';
        return row;
    }).join('');
}

// ===== SAW CALCULATION =====
function hitungSAW() {
    if (!dataAlternatif.length || !dataKriteria.length || !dataNilai.length) {
        document.getElementById('nilaiPembanding').innerHTML = '<p class="empty-state">Data belum cukup untuk perhitungan SAW.</p>';
        document.getElementById('tabelNormalisasi').innerHTML = '';
        document.getElementById('tabelTerbobot').innerHTML = '';
        document.getElementById('tabelRanking').innerHTML = '';
        document.getElementById('hasilTerbaik').innerHTML = 'Belum ada data yang cukup untuk menentukan keputusan.';
        return;
    }

    // Build matriks from dataNilai
    const matriks = dataAlternatif.map(alt => {
        return dataKriteria.map(krit => {
            const n = dataNilai.find(v => v.alternatif_id === alt.id && v.kriteria_id === krit.id);
            return n ? parseFloat(n.nilai) : 0;
        });
    });

    // Check if we have enough data
    const hasAllValues = matriks.every(row => row.every(val => val > 0));
    if (!hasAllValues) {
        document.getElementById('nilaiPembanding').innerHTML = '<p class="empty-state">Beberapa nilai alternatif belum diisi (bernilai 0). Lengkapi data untuk perhitungan SAW yang akurat.</p>';
    }

    const maxValues = [];
    const minValues = [];

    for (let j = 0; j < dataKriteria.length; j++) {
        const kolom = matriks.map(row => row[j]).filter(v => v > 0);
        maxValues[j] = kolom.length ? Math.max(...kolom) : 1;
        minValues[j] = kolom.length ? Math.min(...kolom) : 1;
    }

    const normalisasi = matriks.map(row => {
        return row.map((nilai, index) => {
            if (nilai === 0) return 0;
            if (dataKriteria[index].jenis === 'benefit') {
                return nilai / maxValues[index];
            }
            return minValues[index] / nilai;
        });
    });

    const terbobot = normalisasi.map(row => {
        return row.map((nilaiNormal, index) => nilaiNormal * parseFloat(dataKriteria[index].bobot));
    });

    const hasil = dataAlternatif.map((item, index) => {
        const nilaiAkhir = terbobot[index].reduce((total, nilai) => total + nilai, 0);
        return {
            ...item,
            nilaiAkhir,
            normalisasi: normalisasi[index],
            terbobot: terbobot[index]
        };
    });

    const hasilRanking = [...hasil].sort((a, b) => b.nilaiAkhir - a.nilaiAkhir);

    tampilNilaiPembanding(maxValues, minValues);
    tampilNormalisasi(normalisasi);
    tampilTerbobot(terbobot, hasil);
    tampilRanking(hasilRanking);
}

function tampilNilaiPembanding(maxValues, minValues) {
    const container = document.getElementById('nilaiPembanding');
    let html = '<h3>Nilai Maksimum dan Minimum Setiap Kriteria</h3>';
    html += "<div class='chips'>";
    dataKriteria.forEach((item, index) => {
        html += `
            <span class="chip">
                <strong>${item.kode}</strong> | max: ${maxValues[index]} | min: ${minValues[index]} | ${item.jenis}
            </span>
        `;
    });
    html += '</div>';
    container.innerHTML = html;
}

function tampilNormalisasi(normalisasi) {
    // Dynamic thead
    const thead = document.getElementById('theadNormalisasi');
    let headerHtml = '<tr><th>Alternatif</th>';
    dataKriteria.forEach(k => { headerHtml += `<th>${k.kode}</th>`; });
    headerHtml += '</tr>';
    thead.innerHTML = headerHtml;

    const tbody = document.getElementById('tabelNormalisasi');
    tbody.innerHTML = normalisasi.map((row, index) => `
        <tr>
            <td><strong>${dataAlternatif[index].kode}</strong></td>
            ${row.map(val => `<td>${formatAngka(val)}</td>`).join('')}
        </tr>
    `).join('');
}

function tampilTerbobot(terbobot, hasil) {
    // Dynamic thead
    const thead = document.getElementById('theadTerbobot');
    let headerHtml = '<tr><th>Alternatif</th>';
    dataKriteria.forEach(k => { headerHtml += `<th>${k.kode} * ${formatAngka(k.bobot, 2)}</th>`; });
    headerHtml += '<th>Nilai Akhir</th></tr>';
    thead.innerHTML = headerHtml;

    const tbody = document.getElementById('tabelTerbobot');
    tbody.innerHTML = terbobot.map((row, index) => `
        <tr>
            <td><strong>${hasil[index].kode}</strong></td>
            ${row.map(val => `<td>${formatAngka(val, 4)}</td>`).join('')}
            <td><strong>${formatAngka(hasil[index].nilaiAkhir, 4)}</strong></td>
        </tr>
    `).join('');
}

function tampilRanking(hasil) {
    const tbody = document.getElementById('tabelRanking');
    tbody.innerHTML = hasil.map((item, index) => {
        let keputusan = 'Alternatif Pendukung';
        if (index === 0) keputusan = 'Prioritas Utama';
        if (index === 1) keputusan = 'Prioritas Kedua';
        if (index === 2) keputusan = 'Prioritas Ketiga';

        return `
            <tr class="${index === 0 ? 'best-row' : ''}">
                <td><strong>${index + 1}</strong></td>
                <td>${item.kode}</td>
                <td>${item.zona}<br><span>${item.nama}</span></td>
                <td>${item.jadwal}</td>
                <td>${item.pompa}</td>
                <td><strong>${formatAngka(item.nilaiAkhir, 4)}</strong></td>
                <td>${keputusan}</td>
            </tr>
        `;
    }).join('');

    if (hasil.length > 0) {
        const terbaik = hasil[0];
        document.getElementById('hasilTerbaik').innerHTML = `
            Alternatif terbaik adalah <strong>${terbaik.kode} - ${terbaik.nama}</strong> pada <strong>${terbaik.zona}</strong>
            dengan nilai akhir <strong>${formatAngka(terbaik.nilaiAkhir, 4)}</strong>.
            Keputusan sistem: lakukan penyiraman pada jadwal <strong>${terbaik.jadwal}</strong>, gunakan
            <strong>${terbaik.pompa}</strong>, dan berikan intensitas air <strong>${terbaik.intensitas_air}</strong>.
        `;
    }
}

// ===== DELETE: ALTERNATIF (cascade) =====
function hapusAlternatif(id, kode) {
    openDeleteModal(
        `Hapus alternatif "${kode}"? Semua data nilai terkait juga akan dihapus.`,
        async () => {
            // 1. Hapus nilai_alternatif terkait
            const { error: nilaiErr } = await supabaseClient
                .from('nilai_alternatif')
                .delete()
                .eq('alternatif_id', id);

            if (nilaiErr) {
                console.error('Error hapus nilai_alternatif (cascade alt):', nilaiErr);
                showToast('Gagal hapus data nilai terkait: ' + nilaiErr.message, 'error');
                return;
            }

            // 2. Hapus alternatif
            const { error: altErr } = await supabaseClient
                .from('alternatif')
                .delete()
                .eq('id', id);

            if (altErr) {
                console.error('Error hapus alternatif:', altErr);
                showToast('Gagal hapus alternatif: ' + altErr.message, 'error');
                return;
            }
            await fetchAll();
        }
    );
}

// ===== DELETE: KRITERIA (cascade) =====
function hapusKriteria(id, kode) {
    openDeleteModal(
        `Hapus kriteria "${kode}"? Semua data nilai terkait juga akan dihapus.`,
        async () => {
            // 1. Hapus nilai_alternatif terkait
            const { error: nilaiErr } = await supabaseClient
                .from('nilai_alternatif')
                .delete()
                .eq('kriteria_id', id);

            if (nilaiErr) {
                console.error('Error hapus nilai_alternatif (cascade krit):', nilaiErr);
                showToast('Gagal hapus data nilai terkait: ' + nilaiErr.message, 'error');
                return;
            }

            // 2. Hapus kriteria
            const { error: kritErr } = await supabaseClient
                .from('kriteria')
                .delete()
                .eq('id', id);

            if (kritErr) {
                console.error('Error hapus kriteria:', kritErr);
                showToast('Gagal hapus kriteria: ' + kritErr.message, 'error');
                return;
            }
            await fetchAll();
        }
    );
}

// ===== DELETE: NILAI ALTERNATIF =====
function hapusNilaiAlternatif(id, label) {
    openDeleteModal(
        `Hapus nilai "${label}"?`,
        async () => {
            const { error } = await supabaseClient
                .from('nilai_alternatif')
                .delete()
                .eq('id', id);

            if (error) {
                console.error('Error hapus nilai_alternatif:', error);
                showToast('Gagal hapus nilai: ' + error.message, 'error');
                return;
            }
            await fetchAll();
        }
    );
}

// ===== FORM: ALTERNATIF =====
function getGeneratedKode() {
    if (!dataAlternatif || dataAlternatif.length === 0) return 'A1';
    
    const codes = dataAlternatif.map(a => a.kode);
    let maxNum = 0;
    codes.forEach(code => {
        const match = code.match(/A(\d+)/);
        if (match) {
            maxNum = Math.max(maxNum, parseInt(match[1]));
        }
    });
    return 'A' + (maxNum + 1);
}

function generateNamaAlternatif(zona, jadwal) {
    if (!zona || !jadwal) return '';
    
    const jadwalName = jadwal.includes('06.00 - 07.00') ? 'Pagi' :
                       jadwal.includes('07.00 - 08.00') ? 'Pagi 2' :
                       jadwal.includes('11.00 - 12.00') ? 'Siang' :
                       jadwal.includes('15.00 - 16.00') ? 'Sore' :
                       jadwal.includes('16.00 - 17.00') ? 'Sore 2' : '';
    
    return `Irigasi ${zona} ${jadwalName}`;
}

function updateAlternatifNama() {
    const zona = document.getElementById('altZona').value;
    const jadwal = document.getElementById('altJadwal').value;
    
    if (zona && jadwal) {
        document.getElementById('altNama').value = generateNamaAlternatif(zona, jadwal);
    }
}

function openFormAlternatif() {
    document.getElementById('formAlternatifTitle').textContent = 'Tambah Alternatif';
    document.getElementById('formAlternatif').reset();
    document.getElementById('altEditId').value = '';
    
    // Set kode otomatis
    document.getElementById('altKode').value = getGeneratedKode();
    
    // Reset dropdowns
    document.getElementById('altZona').value = '';
    document.getElementById('altJadwal').value = '';
    document.getElementById('altIntensitas').value = '';
    document.getElementById('altPompa').value = '';
    
    // Reset nama (akan diisi otomatis saat pilih zona & jadwal)
    document.getElementById('altNama').value = '';
    
    document.getElementById('formAlternatifModal').classList.add('active');
}

function openEditAlternatif(id) {
    const item = dataAlternatif.find(a => a.id === id);
    if (!item) return;
    
    document.getElementById('formAlternatifTitle').textContent = 'Edit Alternatif';
    document.getElementById('altEditId').value = item.id;
    document.getElementById('altKode').value = item.kode; // Readonly tetap kode asli
    document.getElementById('altZona').value = item.zona;
    document.getElementById('altJadwal').value = item.jadwal;
    document.getElementById('altIntensitas').value = item.intensitas_air;
    document.getElementById('altPompa').value = item.pompa;
    document.getElementById('altNama').value = item.nama;
    document.getElementById('formAlternatifModal').classList.add('active');
}

function closeFormAlternatif() {
    document.getElementById('formAlternatifModal').classList.remove('active');
}

async function submitAlternatif(e) {
    e.preventDefault();
    
    // Validasi dropdown
    const kode = document.getElementById('altKode').value.trim();
    const zona = document.getElementById('altZona').value;
    const jadwal = document.getElementById('altJadwal').value;
    const intensitas = document.getElementById('altIntensitas').value;
    const pompa = document.getElementById('altPompa').value;
    const nama = document.getElementById('altNama').value.trim();
    
    if (!zona || !jadwal || !intensitas || !pompa || !nama) {
        showToast('Semua field harus dipilih/diisi!', 'error');
        return;
    }
    
    const editId = document.getElementById('altEditId').value;
    const payload = {
        kode: kode,
        zona: 'Zona ' + zona,
        nama: nama,
        jadwal: jadwal,
        intensitas_air: intensitas,
        pompa: pompa
    };

    try {
        if (editId) {
            const { error } = await supabaseClient.from('alternatif').update(payload).eq('id', editId);
            if (error) throw error;
            showToast('Alternatif berhasil diperbarui.', 'success');
        } else {
            const { error } = await supabaseClient.from('alternatif').insert([payload]);
            if (error) throw error;
            showToast('Alternatif berhasil ditambahkan.', 'success');
        }
        closeFormAlternatif();
        await fetchAll();
    } catch (err) {
        console.error('Submit alternatif error:', err);
        showToast('Gagal menyimpan: ' + (err.message || 'Error'), 'error');
    }
}

// ===== FORM: KRITERIA =====
function openFormKriteria() {
    document.getElementById('formKriteriaTitle').textContent = 'Tambah Kriteria';
    document.getElementById('formKriteria').reset();
    document.getElementById('kritEditId').value = '';
    document.getElementById('formKriteriaModal').classList.add('active');
}

function openEditKriteria(id) {
    const item = dataKriteria.find(k => k.id === id);
    if (!item) return;
    document.getElementById('formKriteriaTitle').textContent = 'Edit Kriteria';
    document.getElementById('kritEditId').value = item.id;
    document.getElementById('kritKode').value = item.kode;
    document.getElementById('kritNama').value = item.nama;
    // Dropdown bobot: cocokkan value dengan option (mis. 0.30 -> "0.3", 1.0 -> "1")
    document.getElementById('kritBobot').value = String(parseFloat(item.bobot));
    document.getElementById('kritJenis').value = item.jenis;
    document.getElementById('kritAlasan').value = item.alasan;
    document.getElementById('formKriteriaModal').classList.add('active');
}

function closeFormKriteria() {
    document.getElementById('formKriteriaModal').classList.remove('active');
}

async function submitKriteria(e) {
    e.preventDefault();
    const editId = document.getElementById('kritEditId').value;
    const payload = {
        kode: document.getElementById('kritKode').value.trim(),
        nama: document.getElementById('kritNama').value.trim(),
        bobot: parseFloat(document.getElementById('kritBobot').value),
        jenis: document.getElementById('kritJenis').value,
        alasan: document.getElementById('kritAlasan').value.trim()
    };

    try {
        if (editId) {
            const { error } = await supabaseClient.from('kriteria').update(payload).eq('id', editId);
            if (error) throw error;
            showToast('Kriteria berhasil diperbarui.', 'success');
        } else {
            const { error } = await supabaseClient.from('kriteria').insert([payload]);
            if (error) throw error;
            showToast('Kriteria berhasil ditambahkan.', 'success');
        }
        closeFormKriteria();
        await fetchAll();
    } catch (err) {
        console.error('Submit kriteria error:', err);
        showToast('Gagal menyimpan: ' + (err.message || 'Error'), 'error');
    }
}

// ===== FORM: NILAI ALTERNATIF =====
function openFormNilai() {
    document.getElementById('formNilaiTitle').textContent = 'Tambah Nilai Alternatif';
    document.getElementById('formNilai').reset();
    document.getElementById('nilaiEditId').value = '';

    // Populate dropdowns
    const altSelect = document.getElementById('nilaiAltId');
    altSelect.innerHTML = dataAlternatif.map(a => `<option value="${a.id}">${a.kode} - ${a.zona}</option>`).join('');

    const kritSelect = document.getElementById('nilaiKritId');
    kritSelect.innerHTML = dataKriteria.map(k => `<option value="${k.id}">${k.kode} - ${k.nama}</option>`).join('');

    document.getElementById('formNilaiModal').classList.add('active');
}

function openEditNilai(id) {
    const item = dataNilai.find(n => n.id === id);
    if (!item) return;
    document.getElementById('formNilaiTitle').textContent = 'Edit Nilai';
    document.getElementById('nilaiEditId').value = item.id;

    const altSelect = document.getElementById('nilaiAltId');
    altSelect.innerHTML = dataAlternatif.map(a => `<option value="${a.id}">${a.kode} - ${a.zona}</option>`).join('');
    altSelect.value = item.alternatif_id;

    const kritSelect = document.getElementById('nilaiKritId');
    kritSelect.innerHTML = dataKriteria.map(k => `<option value="${k.id}">${k.kode} - ${k.nama}</option>`).join('');
    kritSelect.value = item.kriteria_id;

    document.getElementById('nilaiNilai').value = item.nilai;
    document.getElementById('formNilaiModal').classList.add('active');
}

function closeFormNilai() {
    document.getElementById('formNilaiModal').classList.remove('active');
}

async function submitNilai(e) {
    e.preventDefault();
    const editId = document.getElementById('nilaiEditId').value;
    const payload = {
        alternatif_id: parseInt(document.getElementById('nilaiAltId').value),
        kriteria_id: parseInt(document.getElementById('nilaiKritId').value),
        nilai: parseFloat(document.getElementById('nilaiNilai').value)
    };

    try {
        if (editId) {
            const { error } = await supabaseClient.from('nilai_alternatif').update(payload).eq('id', editId);
            if (error) throw error;
            showToast('Nilai berhasil diperbarui.', 'success');
        } else {
            // Cek apakah kombinasi alternatif_id + kriteria_id sudah ada
            const { data: existing, error: checkError } = await supabaseClient
                .from('nilai_alternatif')
                .select('id')
                .eq('alternatif_id', payload.alternatif_id)
                .eq('kriteria_id', payload.kriteria_id)
                .maybeSingle();
            if (checkError) throw checkError;

            if (existing) {
                // Sudah ada -> update nilai lama
                const { error } = await supabaseClient
                    .from('nilai_alternatif')
                    .update({ nilai: payload.nilai })
                    .eq('id', existing.id);
                if (error) throw error;
                showToast('Nilai sudah ada, berhasil diperbarui.', 'success');
            } else {
                // Belum ada -> insert data baru
                const { error } = await supabaseClient.from('nilai_alternatif').insert([payload]);
                if (error) throw error;
                showToast('Nilai berhasil ditambahkan.', 'success');
            }
        }
        closeFormNilai();
        await fetchAll();
    } catch (err) {
        console.error('Submit nilai error:', err);
        showToast('Gagal menyimpan: ' + (err.message || 'Error'), 'error');
    }
}

// ===== RESET (HAPUS SEMUA) NILAI MILIK SATU ALTERNATIF =====
function hapusSemuaNilaiAlternatif(alternatifId, kodeAlternatif) {
    const jumlah = dataNilai.filter(n => n.alternatif_id === alternatifId).length;
    if (jumlah === 0) {
        showToast(`Alternatif ${kodeAlternatif} belum memiliki nilai untuk direset.`, 'info');
        return;
    }
    openDeleteModal(
        `Reset semua nilai (${jumlah} data) milik alternatif "${kodeAlternatif}"? Tindakan ini tidak dapat dibatalkan.`,
        async () => {
            const { error } = await supabaseClient
                .from('nilai_alternatif')
                .delete()
                .eq('alternatif_id', alternatifId);
            if (error) {
                console.error('Reset nilai error:', error);
                throw error; // dilempar agar executeDelete menampilkan toast gagal
            }
            await fetchAll(); // refresh data + chart + matriks setelah berhasil
        }
    );
}

// ===== EXPORT FUNCTIONS TO GLOBAL SCOPE =====
// Tombol & form memakai inline onclick/onsubmit, jadi semua fungsi yang dirujuk
// dari HTML (statis maupun yang dirender dinamis) harus tersedia di window.
window.openFormAlternatif = openFormAlternatif;
window.openFormKriteria = openFormKriteria;
window.openFormNilai = openFormNilai;
window.openEditAlternatif = openEditAlternatif;
window.openEditKriteria = openEditKriteria;
window.openEditNilai = openEditNilai;
window.closeFormAlternatif = closeFormAlternatif;
window.closeFormKriteria = closeFormKriteria;
window.closeFormNilai = closeFormNilai;
window.closeDeleteModal = closeDeleteModal;
window.submitAlternatif = submitAlternatif;
window.submitKriteria = submitKriteria;
window.submitNilai = submitNilai;
window.hapusAlternatif = hapusAlternatif;
window.hapusKriteria = hapusKriteria;
window.hapusNilaiAlternatif = hapusNilaiAlternatif;
window.hapusSemuaNilaiAlternatif = hapusSemuaNilaiAlternatif;
window.updateAlternatifNama = updateAlternatifNama;

// ===== INIT =====
document.addEventListener('DOMContentLoaded', () => {
    fetchAll();
});
