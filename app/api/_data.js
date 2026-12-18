// Registered teams and judges. Edit here to change them.
// Judges: `hon` is the honorific shown before the full name (Sir / Madam).
const T = [
  ['kiso_parina_vai', 'Fahim Khan Alif', ['Md. mahmud Shefa']],
  ['PCIU_NULL', 'Iftekhar Hossen Ovi', ['Niloy Acharjee', 'Sabbir Mahmud']],
  ['EduNova', 'Tyaba Akter', ['Humaira Kabir Ahona']],
  ['BONGBONDHU', 'M KH TAMIM', ['Md Jahidul Islam Roni']],
  ['AETHRIX', 'Md. Sakibul Islam Sakib', ['Peal Chowdhury', 'Tisha Barua', 'Brinti Saha']],
  ['Neural Nexus 34', 'Jahid Hasan', ['Nila Mone Das']],
  ['Mynul Islam Emon', 'Mynul Islam', ['Mamun ur Rashid']],
  ['Spicy', 'Pritom Pal', ['Taisaw Chak']],
  ['Gen-Z squad', 'MD Ibrahim', ['Md Omar Faruk Ovi', 'MD Siam Uddin', 'Mst. Saima Safwat']],
];
const slug = n => 't_' + String(n).toLowerCase().replace(/[^a-z0-9]+/g, '').slice(0, 40);
const TEAMS = T.map(([name, leader, members]) => ({ id: slug(name), name, leader, members }));
const JUDGES = [
  { id: 'j_maherab', hon: 'Sir', name: 'Md. Maherab Hasan', title: 'Lecturer, Department of CSE, PCIU', url: 'https://www.portcity.edu.bd/HomePage/SubPageDetailsInfo/2419/Teacher/md-maherab-hasan' },
  { id: 'j_zarin', hon: 'Madam', name: 'Zarin Rafah Chowdhury', title: 'Lecturer, Department of CSE, PCIU', url: 'https://www.portcity.edu.bd/HomePage/SubPageDetailsInfo/2432/Teacher/zarin-rafah-chowdhury' },
];
module.exports = { TEAMS, JUDGES };
