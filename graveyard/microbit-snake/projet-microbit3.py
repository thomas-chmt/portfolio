from microbit import*
from random import randint

# Définitinition des variable

directions = [[1,0],[0,-1],[-1,0],[0,1]]    # [1,0]  =>droite       direction 1
                                            # [-1,0] =>gauche       direction 2
                                            # [0,1]  =>bas          direction 3
                                            # [0,-1] =>haut         direction 4
serpent=[[0,0]]
xfruit=3                                                #randint(1,4)
yfruit=2                                                #randint(1,4)
meat = display.set_pixel(xfruit,yfruit,9)
direction = 1
def fruit(serpent,direction,xfruit,yfruit):
    if xfruit == serpent[0][0] and yfruit == serpent[0][1]:
        xfruit=randint(1,4)
        yfruit=randint(1,4) 
        display.clear(fruit)
        fruit = display.set_pixel(xfruit,yfruit,9)
        x=serpent[-1][0]
        y=serpent[-1][1]
        serpent.append([x,y])
    return(serpent,direction,xfruit,yfruit)
    
    
        
        
def deplacement(serpent,direction,xfruit,yfruit):
    listock=serpent
    display.clear()
    meat = display.set_pixel(xfruit,yfruit,9)
    for i in range(len(serpent)):
        if i==0 :
            if direction==1:
                    serpent[i][0] += 1
                    fruit(serpent,direction,xfruit,yfruit)
            elif direction==2:
                    serpent[i][0] -= 1
                    fruit(serpent,direction,xfruit,yfruit)
            elif direction==3:
                    serpent[i][1] += 1
                    fruit(serpent,direction,xfruit,yfruit)
            elif direction==4:
                    serpent[i][1] -= 1
                    fruit(serpent,direction,xfruit,yfruit)
        else :
            serpent[i]=listock[i-1]
        display.set_pixel(serpent[i][0],serpent[i][1],9)
    sleep(500)
    return(serpent,direction,xfruit,yfruit)

def droite(serpent,direction,xfruit,yfruit):
    if button_b.is_pressed():
        if serpent[0][1]<2:
            direction=3
            deplacement(serpent,direction,xfruit,yfruit)
        else :
            direction=4
            deplacement(serpent,direction,xfruit,yfruit)
    elif serpent[0][0]==4:
        display.clear()
        display.scroll("perdu")
    else :
        deplacement(serpent,direction,xfruit,yfruit)
    return(serpent,direction,xfruit,yfruit)

def gauche(serpent,direction,xfruit,yfruit):
    if button_b.is_pressed():
        if serpent[0][1]<2:
            direction=3
            deplacement(serpent,direction,xfruit,yfruit)
        else :
            direction=4
            deplacement(serpent,direction,xfruit,yfruit)
    elif serpent[0][0]==0:
        display.clear()
        display.scroll("perdu")
    else :
        deplacement(serpent,direction,xfruit,yfruit)
    return(serpent,direction,xfruit,yfruit)
    
def bas(serpent,direction,xfruit,yfruit):
    if button_b.is_pressed():
        if serpent[0][0]<2:
            direction=1
            deplacement(serpent,direction,xfruit,yfruit)
        else :
            direction=2
            deplacement(serpent,direction,xfruit,yfruit)
    elif serpent[0][0]==4:
        display.clear()
        display.scroll("perdu")
    else :
        deplacement(serpent,direction,xfruit,yfruit)
    return(serpent,direction,xfruit,yfruit)
    
def bas(serpent,direction,xfruit,yfruit):
    if button_b.is_pressed():
        if serpent[0][0]<2:
            direction=1
            deplacement(serpent,direction,xfruit,yfruit)
        else :
            direction=2
            deplacement(serpent,direction,xfruit,yfruit)
    elif serpent[0][0]==0:
        display.clear()
        display.scroll("perdu")
    else :
        deplacement(serpent,direction,xfruit,yfruit)
    return(serpent,direction,xfruit,yfruit)
    

while True:     # on crée une bouccle infinie
    serpent=[[0,0]]
    xfruit=3                                                #randint(1,4)
    yfruit=2                                                #randint(1,4)
    meat = display.set_pixel(xfruit,yfruit,9)
    while direction==1:
        droite(serpent,direction,xfruit,yfruit)
    while direction==2:
        gauche(serpent,direction,xfruit,yfruit)
    while direction==3:
        bas(serpent,direction,xfruit,yfruit)
    while direction==4:
        haut(serpent,direction,xfruit,yfruit)
    if len(serpent) == 25:            #   l'ecran etant d'un taille de 5x5 si le serpent a une taille de 25 led c'est le maximum
        display.scroll("gagné")     #   donc on affiche Gagné     
        break
    