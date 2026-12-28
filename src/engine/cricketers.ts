import type { Role } from './types.ts'

/** Real cricketers by role, then tier from A* to D, strongest first. Tiers are a judgement, not official ratings. */
export const CRICKETERS: Record<Role, string[]> = {
  BAT: [
    'Virat Kohli, Suryakumar Yadav, Travis Head, Abhishek Sharma, Yashasvi Jaiswal',
    'Shubman Gill, Rohit Sharma, Shreyas Iyer, Harry Brook, Tilak Varma, Ruturaj Gaikwad, David Miller',
    'Sai Sudharsan, Rajat Patidar, Vaibhav Suryavanshi, Tim David, Aiden Markram, Rinku Singh, Dewald Brevis, David Warner, Shimron Hetmyer, Faf du Plessis, Jake Fraser-McGurk',
    'Priyansh Arya, Devdutt Padikkal, Shashank Singh, Kane Williamson, Steve Smith, Ajinkya Rahane, Nehal Wadhera, Ben Duckett, Rovman Powell, Ayush Badoni, Prithvi Shaw',
    'Ayush Mhatre, Angkrish Raghuvanshi, Naman Dhir, Karun Nair, Sameer Rizvi, Abdul Samad, Rahul Tripathi, Mayank Agarwal, Manish Pandey, Shaik Rasheed, Swastik Chikara',
  ],
  WK: [
    'Heinrich Klaasen',
    'Jos Buttler, Rishabh Pant, KL Rahul',
    'Nicholas Pooran, Sanju Samson, Phil Salt, Ishan Kishan',
    'Quinton de Kock, Prabhsimran Singh, Jitesh Sharma, Dhruv Jurel, MS Dhoni',
    'Abishek Porel, Urvil Patel, Robin Minz, Anuj Rawat, Kumar Kushagra',
  ],
  AR: [
    'Hardik Pandya, Ravindra Jadeja, Axar Patel, Cameron Green',
    'Marco Jansen, Sam Curran, Glenn Maxwell, Marcus Stoinis, Liam Livingstone',
    'Sunil Narine, Mitchell Marsh, Shivam Dube, Washington Sundar, Nitish Kumar Reddy, Will Jacks, Azmatullah Omarzai, Rachin Ravindra',
    'Krunal Pandya, Riyan Parag, Mitchell Santner, Jacob Bethell, Romario Shepherd, Jason Holder, Moeen Ali',
    'Rahul Tewatia, Vipraj Nigam, Harpreet Brar, Ramandeep Singh, Shahbaz Ahmed, Deepak Hooda, Anukul Roy, Vijay Shankar',
  ],
  FST: [
    'Jasprit Bumrah, Pat Cummins, Mitchell Starc, Kagiso Rabada',
    'Arshdeep Singh, Josh Hazlewood, Jofra Archer, Mohammed Siraj, Trent Boult, Mohammed Shami',
    'Prasidh Krishna, Bhuvneshwar Kumar, Matheesha Pathirana, Harshal Patel, Harshit Rana, Lungi Ngidi, Lockie Ferguson, Anrich Nortje, Deepak Chahar, Gerald Coetzee',
    'Khaleel Ahmed, Nathan Ellis, Avesh Khan, Mayank Yadav, T Natarajan, Matt Henry, Shardul Thakur, Mukesh Kumar, Spencer Johnson, Umran Malik',
    'Anshul Kamboj, Sandeep Sharma, Vaibhav Arora, Akash Deep, Tushar Deshpande, Jaydev Unadkat, Mohsin Khan, Rasikh Salam Dar, Yash Thakur, Simarjeet Singh',
  ],
  SPN: [
    'Rashid Khan, Varun Chakaravarthy',
    'Kuldeep Yadav, Yuzvendra Chahal, Wanindu Hasaranga',
    'Noor Ahmad, Ravi Bishnoi, Adam Zampa, Adil Rashid, Maheesh Theekshana, Mujeeb Ur Rahman, Keshav Maharaj',
    'Sai Kishore, Digvesh Rathi, AM Ghazanfar, Akeal Hosein, Rahul Chahar, Suyash Sharma, Tabraiz Shamsi',
    'Zeeshan Ansari, Mayank Markande, Karn Sharma, Kumar Kartikeya, Manimaran Siddharth, Shreyas Gopal',
  ],
}
