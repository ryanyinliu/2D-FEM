/* Copyright (c) 2026 Ryan Liu. All rights reserved. Multiphysics Studio Student - proprietary; see LICENSE.md.
   Copying, redistributing or reselling this file or the app is prohibited without written permission. */
/* reaxffdata.js - the ReaxFF force fields the molecular lab uses. The parameter files are NOT part of the app:
   they are research data published with LAMMPS (https://www.lammps.org, GPL v2) and are downloaded from the LAMMPS
   GitHub repository the first time they are needed, checked against the SHA-256 below and kept on the device
   (molui.js). Users can also load any ReaxFF file of their own. Cite the original papers when publishing results. */
(function (FS) {
  FS.REAXFF_SOURCE = { name: "LAMMPS potentials (release stable_22Jul2025_update4)", license: "GNU GPL v2 (as distributed with LAMMPS)",
    base: "https://raw.githubusercontent.com/lammps/lammps/stable_22Jul2025_update4/potentials/", page: "https://github.com/lammps/lammps/tree/stable_22Jul2025_update4/potentials" };
  FS.REAXFF_FILES = {
    cho: { name: "C/H/O combustion", cite: "Chenoweth, van Duin and Goddard, J. Phys. Chem. A 112, 1040 (2008)", file: "ffield.reax.cho", els: ["C", "H", "O"], sha256: "c5240c07e664dde5626fcdb740be1bdbe5e7e34d919902603db0bf962fea9aee", bytes: 8171 },
    rdx: { name: "C/H/O/N energetic materials", cite: "Strachan, van Duin, Chakraborty, Dasgupta and Goddard, Phys. Rev. Lett. 91, 098301 (2003)", file: "ffield.reax.rdx", els: ["C", "H", "O", "N"], sha256: "b6ced12fc2ba1512b7081cfae79550e8f14402d0fc955f4d29b8366678c4cd0a", bytes: 12757 },
    fc: { name: "C/H/O/N/S/F/Cl (broad organic)", cite: "Singh et al., Phys. Rev. B 87, 104114 (2013)", file: "ffield.reax.FC", note: "Fitted for fluorinated carbon; its S, N and Cl parameters come from earlier ReaxFF sets. Good for exploring molecules with S, F or Cl, not for quantitative drug chemistry.", els: ["C", "H", "O", "N", "S", "F", "Pt", "Cl", "Ni", "X"], sha256: "db41eb3874e43d97fff3fdad16fddba44722854786b61753994aa2ee79971e4d", bytes: 25879 },
  };
})(typeof FS !== "undefined" ? FS : (self.FS = {}));
