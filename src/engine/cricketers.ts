import type { Role } from './types.ts'

/** Real cricketers by role, then tier from A* to D, strongest first. Everyone here has a photo in public/players. Tiers are a judgement, not official ratings. */
export const CRICKETERS: Record<Role, string[]> = {
  BAT: [
    'Virat Kohli, Suryakumar Yadav, Travis Head, Abhishek Sharma, Yashasvi Jaiswal',
    'Shubman Gill, Rohit Sharma, Shreyas Iyer, Tristan Stubbs, Tilak Varma, Ruturaj Gaikwad, David Miller',
    'Sai Sudharsan, Rajat Patidar, Vaibhav Suryavanshi, Tim David, Aiden Markram, Rinku Singh, Dewald Brevis, Finn Allen, Shimron Hetmyer, Sherfane Rutherford, Pathum Nissanka',
    'Priyansh Arya, Devdutt Padikkal, Shashank Singh, Nitish Rana, Sarfaraz Khan, Ajinkya Rahane, Nehal Wadhera, Ashutosh Sharma, Rovman Powell, Ayush Badoni, Prithvi Shaw',
    'Ayush Mhatre, Angkrish Raghuvanshi, Naman Dhir, Karun Nair, Sameer Rizvi, Abdul Samad, Rahul Tripathi, Shahrukh Khan, Manish Pandey, Matthew Breetzke, Aniket Verma',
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
    'Marco Jansen, Glenn Phillips, Venkatesh Iyer, Marcus Stoinis, Liam Livingstone',
    'Sunil Narine, Mitchell Marsh, Shivam Dube, Washington Sundar, Nitish Kumar Reddy, Will Jacks, Azmatullah Omarzai, Rachin Ravindra',
    'Krunal Pandya, Riyan Parag, Mitchell Santner, Jacob Bethell, Romario Shepherd, Jason Holder, Jamie Overton',
    'Rahul Tewatia, Vipraj Nigam, Harpreet Brar, Ramandeep Singh, Shahbaz Ahmed, Suryansh Shedge, Anukul Roy, Nishant Sindhu',
  ],
  FST: [
    'Jasprit Bumrah, Pat Cummins, Mitchell Starc, Kagiso Rabada',
    'Arshdeep Singh, Josh Hazlewood, Jofra Archer, Mohammed Siraj, Trent Boult, Mohammed Shami',
    'Prasidh Krishna, Bhuvneshwar Kumar, Matheesha Pathirana, Harshal Patel, Kyle Jamieson, Lungi Ngidi, Lockie Ferguson, Anrich Nortje, Deepak Chahar, Gerald Coetzee',
    'Khaleel Ahmed, Xavier Bartlett, Avesh Khan, Mayank Yadav, T Natarajan, Matt Henry, Shardul Thakur, Mukesh Kumar, Spencer Johnson, Umran Malik',
    'Anshul Kamboj, Sandeep Sharma, Vaibhav Arora, Kwena Maphaka, Tushar Deshpande, Jaydev Unadkat, Mohsin Khan, Rasikh Salam Dar, Yash Thakur, Vijaykumar Vyshak',
  ],
  SPN: [
    'Rashid Khan, Varun Chakaravarthy',
    'Kuldeep Yadav, Yuzvendra Chahal, Wanindu Hasaranga',
    'Noor Ahmad, Ravi Bishnoi, Sai Kishore, AM Ghazanfar, Akeal Hosein, Rahul Chahar, Digvesh Rathi',
    'Suyash Sharma, Rehan Ahmed, George Linde, Harsh Dubey, Vignesh Puthur, Manav Suthar, Jayant Yadav',
    'Zeeshan Ansari, Mayank Markande, Manimaran Siddharth, Shreyas Gopal, Swapnil Singh, Prashant Solanki',
  ],
}

/** In the first pool, but without a photo. Used only to recognise that pool in an event that has not started. */
export const DROPPED = 'Harry Brook, David Warner, Faf du Plessis, Jake Fraser-McGurk, Kane Williamson, Steve Smith, Ben Duckett, Mayank Agarwal, Shaik Rasheed, Swastik Chikara, Sam Curran, Glenn Maxwell, Moeen Ali, Deepak Hooda, Vijay Shankar, Harshit Rana, Nathan Ellis, Akash Deep, Simarjeet Singh, Adam Zampa, Adil Rashid, Maheesh Theekshana, Mujeeb Ur Rahman, Keshav Maharaj, Tabraiz Shamsi, Karn Sharma, Kumar Kartikeya'.split(', ')
