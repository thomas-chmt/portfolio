import numpy as np
from os import chdir, getcwd
from math import sqrt, exp
from random import shuffle
import csv
import matplotlib.pyplot as plt

moyenne_diametre_orange=0
moyenne_couleur_orange=0
nombre_orange=0
moyenne_diametre_pamplemousse=0
moyenne_couleur_pamplemousse=0
nombre_pamplemousse=0
A=[[0,0]]
B=[[0,0]]

listeFruits = [["Fruit", "diametre", "couleur"],\
               ["orange", "6.3", "0.18"],\
               ["orange", "6.3", "0.35"],\
               ["orange", "6.6", "0.48"],\
               ["orange", "6.7", "0.1"],\
               ["orange", "7.1", "0.45"],\
               ["orange", "7.2", "0.1"],\
               ["orange", "7.4", "0.3"],\
               ["orange", "7.7", "0.85"],\
               ["orange", "8.5", "0.08"],\
               ["pamplemousse", "7.4", "0.6"],\
               ["pamplemousse", "8", "0.7"],\
               ["pamplemousse", "8.2", "0.4"],\
               ["pamplemousse", "8.3", "0.85"],\
               ["pamplemousse", "8.9", "0.7"],\
               ["pamplemousse", "9", "0.9"],\
               ["pamplemousse", "9", "0.4"],\
               ["pamplemousse", "9.4", "0.9"]]

for i in len(listeFruits):
    if listeFruits[i][0]=="orange":
        moyenne_diametre_orange+=listeFruits[i][1]
        moyenne_couleur_orange+=listeFruits[i][2]
        nombre_orange+=1
    elif listeFruits[i][0]=="pamplemousse":
        moyenne_diametre_pamplemousse+=listeFruits[i][1]
        moyenne_couleur_pamplemousse+=listeFruits[i][2]
        nombre_pamplemousse+=1
A[0][0]=moyenne_diametre_orange/nombre_orange
A[0][1]=moyenne_couleur_orange/nombre_orange
B[0][0]=moyenne_diametre_pamplemousse/nombre_pamplemousse
B[0][1]=moyenne_couleur_pamplemousse/nombre_pamplemousse

plt.xlabel('entry a')
plt.ylabel('entry b')